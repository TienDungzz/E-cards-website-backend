CREATE TABLE public.outbox_jobs (
  id uuid PRIMARY KEY,
  type text NOT NULL,
  aggregate_id uuid NOT NULL,
  deduplication_key text NOT NULL UNIQUE,
  safe_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  locked_until timestamptz,
  dispatched_at timestamptz,
  last_enqueued_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX outbox_jobs_dispatch_idx ON public.outbox_jobs (status, available_at);

CREATE TABLE public.occasions (
  id smallint PRIMARY KEY,
  code text NOT NULL UNIQUE,
  label_vi text NOT NULL,
  label_en text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE public.card_styles (LIKE public.occasions INCLUDING ALL);

INSERT INTO public.occasions (id, code, label_vi, label_en) VALUES
  (1, 'birthday', 'Sinh nhật', 'Birthday'),
  (2, 'wedding', 'Đám cưới', 'Wedding'),
  (3, 'lunar_new_year', 'Tết Nguyên đán', 'Lunar New Year'),
  (4, 'halloween', 'Halloween', 'Halloween');
INSERT INTO public.card_styles (id, code, label_vi, label_en) VALUES
  (1, 'scroll', 'Cuộn trang', 'Scroll'),
  (2, 'slider', 'Trình chiếu', 'Slider'),
  (3, 'flipbook', 'Lật trang', 'Flipbook'),
  (4, 'masonry', 'Lưới', 'Masonry');
