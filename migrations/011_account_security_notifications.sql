ALTER TABLE public.email_delivery_intents DROP CONSTRAINT email_delivery_intents_purpose_check;
ALTER TABLE public.email_delivery_intents ADD CHECK(purpose IN
  ('verify_email','reset_password','mfa_reset','mfa_setup_completed','mfa_credential_revoked','password_changed'));
