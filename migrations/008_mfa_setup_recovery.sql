ALTER TABLE public.users ADD COLUMN mfa_state text NOT NULL DEFAULT 'active'
  CHECK(mfa_state IN ('active','bootstrap_pending','recovery_pending'));
ALTER TABLE public.users ADD COLUMN mfa_version bigint NOT NULL DEFAULT 0 CHECK(mfa_version>=0);
ALTER TABLE public.users ADD CHECK(mfa_state='active' OR mfa_enabled);

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY,
  actor_user_id uuid REFERENCES public.users(id),
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  safe_metadata jsonb NOT NULL CHECK(jsonb_typeof(safe_metadata)='object'),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE FUNCTION public.protect_audit_log() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Audit records are append-only'; END; $$;
CREATE TRIGGER protect_audit_log BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.protect_audit_log();

CREATE TABLE public.mfa_setup_requests (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  purpose text NOT NULL CHECK(purpose IN ('bootstrap','recovery')),
  token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),
  auth_role text NOT NULL CHECK(auth_role IN ('customer','staff','admin')),
  identity_version bigint NOT NULL CHECK(identity_version>=0),
  actor_user_id uuid REFERENCES public.users(id),
  operator_reference text CHECK(operator_reference ~ '^[A-Za-z0-9_:-]{3,80}$'),
  ticket text NOT NULL CHECK(ticket ~ '^[A-Za-z0-9_-]{3,80}$'),
  reason text NOT NULL CHECK(reason IN ('initial_admin','lost_device','device_replacement')),
  expected_origin text NOT NULL,
  rp_id text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp()+interval '15 minutes',
  used_at timestamptz,
  revoked_at timestamptz,
  CHECK(expires_at>created_at AND expires_at<=created_at+interval '15 minutes'),
  CHECK((actor_user_id IS NULL)<>(operator_reference IS NULL)),
  CHECK(actor_user_id IS NULL OR actor_user_id<>user_id),
  CHECK((purpose='bootstrap')=(reason='initial_admin')),
  CHECK(purpose<>'bootstrap' OR (actor_user_id IS NULL AND auth_role='admin')),
  UNIQUE(id,user_id)
);
CREATE UNIQUE INDEX mfa_setup_one_open ON public.mfa_setup_requests(user_id)
  WHERE used_at IS NULL AND revoked_at IS NULL;

CREATE TABLE public.mfa_support_challenges (
  id uuid PRIMARY KEY,
  actor_user_id uuid NOT NULL REFERENCES public.users(id),
  session_id uuid NOT NULL,
  target_user_id uuid NOT NULL REFERENCES public.users(id),
  actor_version bigint NOT NULL,
  target_version bigint NOT NULL,
  payload_hash text NOT NULL CHECK(payload_hash ~ '^[0-9a-f]{64}$'),
  challenge text NOT NULL UNIQUE,
  token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),
  expected_origin text NOT NULL,
  rp_id text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT statement_timestamp()+interval '5 minutes',
  consumed_at timestamptz,
  CHECK(actor_user_id<>target_user_id),
  CHECK(expires_at>created_at AND expires_at<=created_at+interval '5 minutes'),
  FOREIGN KEY(session_id,actor_user_id) REFERENCES public.sessions(id,user_id)
);
CREATE UNIQUE INDEX mfa_support_one_open ON public.mfa_support_challenges(actor_user_id) WHERE consumed_at IS NULL;

ALTER TABLE public.mfa_challenges DROP CONSTRAINT mfa_challenges_purpose_check;
ALTER TABLE public.mfa_challenges DROP CONSTRAINT mfa_challenges_check1;
ALTER TABLE public.mfa_challenges DROP CONSTRAINT mfa_challenges_check2;
ALTER TABLE public.mfa_challenges ADD COLUMN setup_request_id uuid;
ALTER TABLE public.mfa_challenges ADD FOREIGN KEY(setup_request_id,user_id) REFERENCES public.mfa_setup_requests(id,user_id);
ALTER TABLE public.mfa_challenges ADD CHECK(purpose IN ('login','enroll','setup'));
ALTER TABLE public.mfa_challenges ADD CHECK((purpose='enroll')=(session_id IS NOT NULL));
ALTER TABLE public.mfa_challenges ADD CHECK((purpose='setup')=(setup_request_id IS NOT NULL));
ALTER TABLE public.mfa_challenges ADD CHECK(
  (purpose IN ('enroll','setup') AND credential_label IS NOT NULL AND length(credential_label) BETWEEN 1 AND 100)
  OR (purpose='login' AND credential_label IS NULL)
);

CREATE FUNCTION public.bump_mfa_identity_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role IS DISTINCT FROM NEW.role OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.password_hash IS DISTINCT FROM NEW.password_hash OR OLD.mfa_enabled IS DISTINCT FROM NEW.mfa_enabled
    OR OLD.email IS DISTINCT FROM NEW.email OR OLD.email_verified_at IS DISTINCT FROM NEW.email_verified_at
    OR OLD.mfa_state IS DISTINCT FROM NEW.mfa_state THEN NEW.mfa_version=OLD.mfa_version+1;
  ELSIF NEW.mfa_version NOT IN (OLD.mfa_version,OLD.mfa_version+1) THEN RAISE EXCEPTION 'Invalid MFA identity version';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER bump_mfa_identity_version BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.bump_mfa_identity_version();

CREATE FUNCTION public.invalidate_mfa_setup_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.mfa_version<>NEW.mfa_version THEN
    UPDATE public.sessions SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE user_id=NEW.id;
    UPDATE public.refresh_tokens SET revoked_at=COALESCE(revoked_at,clock_timestamp())
      WHERE session_id IN (SELECT id FROM public.sessions WHERE user_id=NEW.id);
    UPDATE public.auth_tokens SET used_at=COALESCE(used_at,clock_timestamp()) WHERE user_id=NEW.id;
    UPDATE public.email_delivery_intents SET status='expired',lease_until=NULL,payload_ciphertext=NULL
      WHERE user_id=NEW.id AND purpose IN ('verify_email','reset_password') AND status IN ('pending','sending');
    UPDATE public.mfa_challenges SET consumed_at=COALESCE(consumed_at,clock_timestamp()) WHERE user_id=NEW.id;
    UPDATE public.mfa_setup_requests SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE user_id=NEW.id AND used_at IS NULL;
    UPDATE public.mfa_support_challenges SET consumed_at=COALESCE(consumed_at,clock_timestamp())
      WHERE actor_user_id=NEW.id OR target_user_id=NEW.id;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER invalidate_mfa_setup_state AFTER UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_mfa_setup_state();

CREATE FUNCTION public.invalidate_setup_on_credential_revoke() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.revoked_at IS DISTINCT FROM NEW.revoked_at THEN
    UPDATE public.mfa_setup_requests SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE user_id=NEW.user_id AND used_at IS NULL;
    UPDATE public.mfa_support_challenges SET consumed_at=COALESCE(consumed_at,clock_timestamp())
      WHERE actor_user_id=NEW.user_id OR target_user_id=NEW.user_id;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER invalidate_setup_on_credential_revoke AFTER UPDATE ON public.webauthn_credentials
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_setup_on_credential_revoke();

CREATE FUNCTION public.protect_mfa_setup_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.id IS DISTINCT FROM NEW.id OR OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.purpose IS DISTINCT FROM NEW.purpose
    OR OLD.token_hash IS DISTINCT FROM NEW.token_hash OR OLD.auth_role IS DISTINCT FROM NEW.auth_role
    OR OLD.identity_version IS DISTINCT FROM NEW.identity_version OR OLD.actor_user_id IS DISTINCT FROM NEW.actor_user_id
    OR OLD.operator_reference IS DISTINCT FROM NEW.operator_reference OR OLD.ticket IS DISTINCT FROM NEW.ticket OR OLD.reason IS DISTINCT FROM NEW.reason
    OR OLD.expected_origin IS DISTINCT FROM NEW.expected_origin OR OLD.rp_id IS DISTINCT FROM NEW.rp_id
    OR OLD.created_at IS DISTINCT FROM NEW.created_at OR NEW.expires_at>OLD.expires_at OR NEW.attempts<OLD.attempts
    OR (OLD.used_at IS NOT NULL AND OLD.used_at IS DISTINCT FROM NEW.used_at)
    OR (OLD.revoked_at IS NOT NULL AND OLD.revoked_at IS DISTINCT FROM NEW.revoked_at) THEN RAISE EXCEPTION 'MFA setup identity is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER protect_mfa_setup_request BEFORE UPDATE ON public.mfa_setup_requests
  FOR EACH ROW EXECUTE FUNCTION public.protect_mfa_setup_request();

CREATE FUNCTION public.protect_mfa_support_challenge() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.id IS DISTINCT FROM NEW.id OR OLD.actor_user_id IS DISTINCT FROM NEW.actor_user_id OR OLD.session_id IS DISTINCT FROM NEW.session_id
    OR OLD.target_user_id IS DISTINCT FROM NEW.target_user_id OR OLD.actor_version IS DISTINCT FROM NEW.actor_version
    OR OLD.target_version IS DISTINCT FROM NEW.target_version OR OLD.payload_hash IS DISTINCT FROM NEW.payload_hash
    OR OLD.challenge IS DISTINCT FROM NEW.challenge OR OLD.token_hash IS DISTINCT FROM NEW.token_hash
    OR OLD.expected_origin IS DISTINCT FROM NEW.expected_origin OR OLD.rp_id IS DISTINCT FROM NEW.rp_id
    OR OLD.created_at IS DISTINCT FROM NEW.created_at OR NEW.expires_at>OLD.expires_at OR NEW.attempts<OLD.attempts
    OR (OLD.consumed_at IS NOT NULL AND OLD.consumed_at IS DISTINCT FROM NEW.consumed_at) THEN RAISE EXCEPTION 'MFA support proof is immutable'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER protect_mfa_support_challenge BEFORE UPDATE ON public.mfa_support_challenges
  FOR EACH ROW EXECUTE FUNCTION public.protect_mfa_support_challenge();
CREATE TRIGGER protect_audit_truncate BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION public.protect_audit_log();
