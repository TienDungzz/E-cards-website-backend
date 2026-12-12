ALTER TABLE public.email_delivery_intents ALTER COLUMN auth_token_id DROP NOT NULL;
ALTER TABLE public.email_delivery_intents DROP CONSTRAINT email_delivery_intents_purpose_check;
ALTER TABLE public.email_delivery_intents ADD CHECK(purpose IN ('verify_email','reset_password','mfa_reset','mfa_setup_completed'));
ALTER TABLE public.email_delivery_intents ADD CHECK((purpose IN ('verify_email','reset_password'))=(auth_token_id IS NOT NULL));

CREATE OR REPLACE FUNCTION public.revoke_sessions_after_identity_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role IS DISTINCT FROM NEW.role OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.password_hash IS DISTINCT FROM NEW.password_hash OR OLD.mfa_enabled IS DISTINCT FROM NEW.mfa_enabled
    OR OLD.email IS DISTINCT FROM NEW.email OR (OLD.email_verified_at IS NOT NULL AND NEW.email_verified_at IS NULL) THEN
    UPDATE public.sessions SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE user_id=NEW.id;
    UPDATE public.refresh_tokens SET revoked_at=COALESCE(revoked_at,clock_timestamp())
      WHERE session_id IN (SELECT id FROM public.sessions WHERE user_id=NEW.id);
    UPDATE public.auth_tokens SET used_at=COALESCE(used_at,clock_timestamp()) WHERE user_id=NEW.id;
    UPDATE public.email_delivery_intents SET status='expired',lease_until=NULL,payload_ciphertext=NULL
      WHERE user_id=NEW.id AND purpose IN ('verify_email','reset_password') AND status IN ('pending','sending');
  END IF;
  RETURN NEW;
END; $$;
