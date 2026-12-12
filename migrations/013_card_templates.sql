CREATE TABLE public.card_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
  name text NOT NULL CHECK (btrim(name) <> ''),
  occasion_id smallint REFERENCES public.occasions(id) ON DELETE RESTRICT,
  style_id smallint REFERENCES public.card_styles(id) ON DELETE RESTRICT,
  default_content jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX card_templates_active_page_idx ON public.card_templates (created_at DESC, id DESC)
  WHERE is_active;
