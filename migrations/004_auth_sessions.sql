CREATE TABLE public.sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  auth_role text NOT NULL CHECK(auth_role IN ('customer','staff','admin')),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  password_verified_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  mfa_verified_at timestamptz,
  user_agent_label text,
  CHECK(expires_at>created_at),
  UNIQUE(id,user_id),
  UNIQUE(id,expires_at)
);
CREATE INDEX sessions_user_idx ON public.sessions(user_id);

CREATE TABLE public.refresh_tokens (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  parent_token_id uuid UNIQUE,
  token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK(expires_at>created_at),
  UNIQUE(id,session_id),
  FOREIGN KEY(session_id,expires_at) REFERENCES public.sessions(id,expires_at),
  FOREIGN KEY(parent_token_id,session_id) REFERENCES public.refresh_tokens(id,session_id)
);
CREATE UNIQUE INDEX refresh_one_active_idx ON public.refresh_tokens(session_id) WHERE used_at IS NULL AND revoked_at IS NULL;

CREATE FUNCTION public.revoke_sessions_after_identity_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role IS DISTINCT FROM NEW.role OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.password_hash IS DISTINCT FROM NEW.password_hash OR OLD.mfa_enabled IS DISTINCT FROM NEW.mfa_enabled
    OR OLD.email IS DISTINCT FROM NEW.email OR (OLD.email_verified_at IS NOT NULL AND NEW.email_verified_at IS NULL) THEN
    UPDATE public.sessions SET revoked_at=COALESCE(revoked_at,clock_timestamp()) WHERE user_id=NEW.id;
    UPDATE public.refresh_tokens SET revoked_at=COALESCE(revoked_at,clock_timestamp())
      WHERE session_id IN (SELECT id FROM public.sessions WHERE user_id=NEW.id);
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER users_identity_session_revocation AFTER UPDATE OF role,status,password_hash,mfa_enabled,email,email_verified_at
  ON public.users FOR EACH ROW EXECUTE FUNCTION public.revoke_sessions_after_identity_change();
