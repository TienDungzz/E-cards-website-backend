ALTER TABLE public.mfa_challenges DROP CONSTRAINT mfa_challenges_purpose_check;
ALTER TABLE public.mfa_challenges ADD CHECK(purpose IN ('login','enroll'));
ALTER TABLE public.mfa_challenges ADD COLUMN session_id uuid;
ALTER TABLE public.mfa_challenges ADD COLUMN credential_label text;
ALTER TABLE public.mfa_challenges ADD FOREIGN KEY(session_id,user_id) REFERENCES public.sessions(id,user_id);
ALTER TABLE public.mfa_challenges ADD CHECK((purpose='enroll')=(session_id IS NOT NULL));
ALTER TABLE public.mfa_challenges ADD CHECK(
  (purpose='enroll' AND credential_label IS NOT NULL AND length(credential_label) BETWEEN 1 AND 100)
  OR (purpose='login' AND credential_label IS NULL)
);
