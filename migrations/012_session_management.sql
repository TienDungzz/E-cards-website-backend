ALTER TABLE public.email_delivery_intents DROP CONSTRAINT email_delivery_intents_purpose_check;
ALTER TABLE public.email_delivery_intents ADD CHECK(purpose IN
  ('verify_email','reset_password','mfa_reset','mfa_setup_completed','mfa_credential_revoked','password_changed',
   'session_revoked','sessions_revoked','refresh_replay'));

CREATE INDEX sessions_owner_active_order ON public.sessions(user_id,created_at DESC,id DESC) WHERE revoked_at IS NULL;

CREATE FUNCTION public.protect_session_revocation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.revoked_at IS NOT NULL AND OLD.revoked_at IS DISTINCT FROM NEW.revoked_at THEN
    RAISE EXCEPTION 'Session revocation is permanent';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER protect_session_revocation BEFORE UPDATE OF revoked_at ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.protect_session_revocation();

CREATE FUNCTION public.invalidate_session_capabilities() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.revoked_at IS NOT NULL AND OLD.revoked_at IS DISTINCT FROM NEW.revoked_at THEN
    UPDATE public.refresh_tokens SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE session_id=NEW.id;
    UPDATE public.mfa_challenges SET consumed_at=COALESCE(consumed_at,clock_timestamp()) WHERE session_id=NEW.id;
    UPDATE public.mfa_support_challenges SET consumed_at=COALESCE(consumed_at,clock_timestamp()) WHERE session_id=NEW.id;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER invalidate_session_capabilities AFTER UPDATE OF revoked_at ON public.sessions
  FOR EACH ROW EXECUTE FUNCTION public.invalidate_session_capabilities();
