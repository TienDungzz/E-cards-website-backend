CREATE TABLE public.webauthn_credentials (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  credential_id text NOT NULL UNIQUE CHECK(credential_id ~ '^[A-Za-z0-9_-]+$' AND length(credential_id) BETWEEN 1 AND 1400),
  public_key bytea NOT NULL CHECK(octet_length(public_key) BETWEEN 1 AND 4096),
  rp_id text NOT NULL,
  sign_count bigint NOT NULL DEFAULT 0 CHECK(sign_count BETWEEN 0 AND 4294967295),
  label text NOT NULL,
  transports jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(transports)='array'),
  device_type text NOT NULL CHECK(device_type IN ('singleDevice','multiDevice')),
  backed_up boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  UNIQUE(id,user_id)
);
CREATE TABLE public.mfa_challenges (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  purpose text NOT NULL CHECK(purpose='login'),
  challenge text NOT NULL UNIQUE,
  capability_hash text NOT NULL UNIQUE,
  auth_role text NOT NULL,
  password_fingerprint text NOT NULL,
  password_verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expected_origin text NOT NULL,
  rp_id text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  expires_at timestamptz NOT NULL DEFAULT clock_timestamp()+interval '5 minutes',
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK(expires_at>created_at)
);
CREATE UNIQUE INDEX mfa_one_pending_login ON public.mfa_challenges(user_id) WHERE consumed_at IS NULL;
ALTER TABLE public.sessions ADD COLUMN mfa_credential_id uuid;
ALTER TABLE public.sessions ADD FOREIGN KEY(mfa_credential_id,user_id) REFERENCES public.webauthn_credentials(id,user_id);
ALTER TABLE public.sessions ADD CHECK((mfa_verified_at IS NULL)=(mfa_credential_id IS NULL));

CREATE FUNCTION public.invalidate_mfa_on_identity_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role IS DISTINCT FROM NEW.role OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.password_hash IS DISTINCT FROM NEW.password_hash OR OLD.mfa_enabled IS DISTINCT FROM NEW.mfa_enabled
    OR OLD.email IS DISTINCT FROM NEW.email OR (OLD.email_verified_at IS NOT NULL AND NEW.email_verified_at IS NULL) THEN
    UPDATE public.mfa_challenges SET consumed_at=COALESCE(consumed_at,clock_timestamp()) WHERE user_id=NEW.id;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER users_invalidate_mfa AFTER UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.invalidate_mfa_on_identity_change();

CREATE FUNCTION public.protect_webauthn_credential() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Use credential revocation'; END IF;
  IF OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.credential_id IS DISTINCT FROM NEW.credential_id
    OR OLD.public_key IS DISTINCT FROM NEW.public_key OR OLD.rp_id IS DISTINCT FROM NEW.rp_id
    OR OLD.device_type IS DISTINCT FROM NEW.device_type OR NEW.sign_count<OLD.sign_count
    OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NULL) THEN RAISE EXCEPTION 'Credential identity is immutable'; END IF;
  IF OLD.revoked_at IS DISTINCT FROM NEW.revoked_at THEN
    UPDATE public.sessions SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE user_id=NEW.user_id;
    UPDATE public.refresh_tokens SET revoked_at=COALESCE(revoked_at,clock_timestamp())
      WHERE session_id IN (SELECT id FROM public.sessions WHERE user_id=NEW.user_id);
    UPDATE public.mfa_challenges SET consumed_at=COALESCE(consumed_at,clock_timestamp()) WHERE user_id=NEW.user_id;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER protect_passkey BEFORE UPDATE OR DELETE ON public.webauthn_credentials FOR EACH ROW EXECUTE FUNCTION public.protect_webauthn_credential();
