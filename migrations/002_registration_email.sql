CREATE TABLE public.users (
  id uuid PRIMARY KEY,
  email text NOT NULL CHECK (email = lower(btrim(email)) AND length(email) <= 254),
  password_hash text NOT NULL,
  display_name text,
  role text NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','staff','admin')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  mfa_enabled boolean NOT NULL DEFAULT false,
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX users_email_idx ON public.users (lower(email));

CREATE TABLE public.auth_tokens (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  purpose text NOT NULL CHECK (purpose IN ('verify_email','reset_password')),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (expires_at > created_at),
  UNIQUE(id,user_id,purpose,expires_at)
);
CREATE INDEX auth_tokens_user_idx ON public.auth_tokens(user_id,purpose);

CREATE TABLE public.email_delivery_intents (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.users(id),
  auth_token_id uuid NOT NULL UNIQUE,
  purpose text NOT NULL CHECK (purpose = 'verify_email'),
  expires_at timestamptz NOT NULL,
  payload_ciphertext text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','accepted','rejected','unknown','expired')),
  attempt_id uuid,
  provider_message_id text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(auth_token_id,user_id,purpose,expires_at) REFERENCES public.auth_tokens(id,user_id,purpose,expires_at),
  CHECK ((status IN ('pending','sending')) = (payload_ciphertext IS NOT NULL))
);
