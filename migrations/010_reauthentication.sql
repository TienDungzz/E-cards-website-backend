CREATE TABLE public.reauth_challenges (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  session_id uuid NOT NULL,
  identity_version bigint NOT NULL CHECK(identity_version>=0),
  method text NOT NULL CHECK(method IN ('password','webauthn')),
  action text NOT NULL CHECK(action IN ('mfa.credentials.add','mfa.credentials.revoke','account.password.change')),
  resource_id text NOT NULL,
  payload_hash text NOT NULL CHECK(payload_hash ~ '^[0-9a-f]{64}$'),
  binding_key_id text NOT NULL CHECK(binding_key_id ~ '^[0-9a-f]{64}$'),
  challenge text NOT NULL UNIQUE,
  token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),
  expected_origin text NOT NULL,
  rp_id text,
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp()+interval '5 minutes',
  consumed_at timestamptz,
  CHECK(expires_at>created_at AND expires_at<=created_at+interval '5 minutes'),
  CHECK((method='webauthn')=(rp_id IS NOT NULL)),
  CHECK(method<>'password' OR action='account.password.change'),
  FOREIGN KEY(session_id,user_id) REFERENCES public.sessions(id,user_id),
  UNIQUE(id,user_id,session_id,identity_version,method,action,resource_id,payload_hash,binding_key_id,expected_origin)
);
CREATE UNIQUE INDEX reauth_one_pending_challenge ON public.reauth_challenges(session_id) WHERE consumed_at IS NULL;

CREATE TABLE public.reauth_grants (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  session_id uuid NOT NULL,
  source_challenge_id uuid NOT NULL UNIQUE,
  identity_version bigint NOT NULL,
  verified_method text NOT NULL CHECK(verified_method IN ('password','webauthn')),
  credential_id uuid,
  action text NOT NULL CHECK(action IN ('mfa.credentials.add','mfa.credentials.revoke','account.password.change')),
  resource_id text NOT NULL,
  payload_hash text NOT NULL CHECK(payload_hash ~ '^[0-9a-f]{64}$'),
  binding_key_id text NOT NULL CHECK(binding_key_id ~ '^[0-9a-f]{64}$'),
  token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),
  expected_origin text NOT NULL,
  rp_id text,
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  verified_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  revoked_at timestamptz,
  CHECK(expires_at>created_at AND expires_at<=created_at+interval '5 minutes'),
  CHECK((verified_method='webauthn')=(credential_id IS NOT NULL)),
  CHECK((verified_method='webauthn')=(rp_id IS NOT NULL)),
  CHECK(verified_method<>'password' OR action='account.password.change'),
  FOREIGN KEY(session_id,user_id) REFERENCES public.sessions(id,user_id),
  FOREIGN KEY(credential_id,user_id) REFERENCES public.webauthn_credentials(id,user_id),
  FOREIGN KEY(source_challenge_id,user_id,session_id,identity_version,verified_method,action,resource_id,payload_hash,binding_key_id,expected_origin)
    REFERENCES public.reauth_challenges(id,user_id,session_id,identity_version,method,action,resource_id,payload_hash,binding_key_id,expected_origin),
  UNIQUE(id,user_id,session_id)
);
CREATE UNIQUE INDEX reauth_one_open_grant ON public.reauth_grants(session_id,action,resource_id)
  WHERE consumed_at IS NULL AND revoked_at IS NULL;
ALTER TABLE public.mfa_challenges ADD COLUMN reauth_grant_id uuid;
ALTER TABLE public.mfa_challenges ADD FOREIGN KEY(reauth_grant_id,user_id,session_id) REFERENCES public.reauth_grants(id,user_id,session_id);
ALTER TABLE public.mfa_challenges ADD CHECK(reauth_grant_id IS NULL OR purpose='enroll');

CREATE FUNCTION public.protect_reauth_row() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Reauth history must be retained'; END IF;
  IF (to_jsonb(OLD)-ARRAY['attempts','expires_at','consumed_at','revoked_at'])
    IS DISTINCT FROM (to_jsonb(NEW)-ARRAY['attempts','expires_at','consumed_at','revoked_at'])
    OR NEW.expires_at>OLD.expires_at OR NEW.attempts<OLD.attempts
    OR (OLD.consumed_at IS NOT NULL AND OLD.consumed_at IS DISTINCT FROM NEW.consumed_at) THEN RAISE EXCEPTION 'Reauth binding is immutable'; END IF;
  IF TG_TABLE_NAME='reauth_grants' THEN
    IF OLD.revoked_at IS NOT NULL AND OLD.revoked_at IS DISTINCT FROM NEW.revoked_at THEN RAISE EXCEPTION 'Reauth revocation is permanent'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER protect_reauth_challenge BEFORE UPDATE OR DELETE ON public.reauth_challenges
  FOR EACH ROW EXECUTE FUNCTION public.protect_reauth_row();
CREATE TRIGGER protect_reauth_grant BEFORE UPDATE OR DELETE ON public.reauth_grants
  FOR EACH ROW EXECUTE FUNCTION public.protect_reauth_row();

CREATE FUNCTION public.invalidate_reauth_after_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.mfa_version<>NEW.mfa_version THEN
    UPDATE public.reauth_challenges SET consumed_at=COALESCE(consumed_at,clock_timestamp()) WHERE user_id=NEW.id;
    UPDATE public.reauth_grants SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE user_id=NEW.id AND consumed_at IS NULL;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER invalidate_reauth_identity AFTER UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_reauth_after_identity();

CREATE FUNCTION public.invalidate_reauth_after_session() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.revoked_at IS DISTINCT FROM NEW.revoked_at THEN
    UPDATE public.reauth_challenges SET consumed_at=COALESCE(consumed_at,clock_timestamp()) WHERE session_id=NEW.id;
    UPDATE public.reauth_grants SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE session_id=NEW.id AND consumed_at IS NULL;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER invalidate_reauth_session AFTER UPDATE OF revoked_at ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_reauth_after_session();

CREATE FUNCTION public.invalidate_reauth_after_credential() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.revoked_at IS DISTINCT FROM NEW.revoked_at THEN
    UPDATE public.reauth_challenges SET consumed_at=COALESCE(consumed_at,clock_timestamp()) WHERE user_id=NEW.user_id;
    UPDATE public.reauth_grants SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE user_id=NEW.user_id AND consumed_at IS NULL;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER invalidate_reauth_credential AFTER UPDATE OF revoked_at ON public.webauthn_credentials
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_reauth_after_credential();
