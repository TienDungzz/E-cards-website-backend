CREATE TABLE public.plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code = lower(btrim(code)) AND code ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  name text NOT NULL CHECK (btrim(name) <> ''),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz(3) NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE public.plan_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (plan_id, version)
);

CREATE INDEX plan_versions_published_idx ON public.plan_versions (plan_id, version DESC)
  WHERE is_published;

CREATE TABLE public.features (
  code text PRIMARY KEY CHECK (code = lower(btrim(code)) AND code ~ '^[a-z][a-z0-9_]{0,63}$'),
  value_type text NOT NULL CHECK (value_type IN ('boolean', 'integer')),
  description text NOT NULL CHECK (btrim(description) <> '')
);

INSERT INTO public.features (code, value_type, description) VALUES
  ('max_distinct_templates', 'integer', 'Maximum distinct templates usable within a Plus subscription period');

CREATE TABLE public.plan_features (
  plan_version_id uuid NOT NULL REFERENCES public.plan_versions(id) ON DELETE RESTRICT,
  feature_code text NOT NULL REFERENCES public.features(code) ON DELETE RESTRICT,
  enabled boolean NOT NULL,
  limit_value bigint CHECK (limit_value IS NULL OR limit_value >= 0),
  PRIMARY KEY (plan_version_id, feature_code)
);

CREATE TABLE public.plan_templates (
  plan_version_id uuid NOT NULL REFERENCES public.plan_versions(id) ON DELETE RESTRICT,
  template_id uuid NOT NULL REFERENCES public.card_templates(id) ON DELETE RESTRICT,
  PRIMARY KEY (plan_version_id, template_id)
);

CREATE INDEX plan_templates_template_idx ON public.plan_templates (template_id);

CREATE FUNCTION public.protect_feature_value_type() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.value_type IS DISTINCT FROM NEW.value_type
    AND EXISTS (SELECT 1 FROM public.plan_features WHERE feature_code = OLD.code) THEN
    RAISE EXCEPTION 'Feature value_type cannot change while referenced';
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER protect_feature_value_type BEFORE UPDATE OF value_type ON public.features
  FOR EACH ROW EXECUTE FUNCTION public.protect_feature_value_type();

CREATE FUNCTION public.guard_plan_feature() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  published boolean;
  feature_type text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.plan_version_id IS DISTINCT FROM NEW.plan_version_id THEN
    PERFORM id FROM public.plan_versions WHERE id IN (OLD.plan_version_id, NEW.plan_version_id) ORDER BY id FOR UPDATE;
    SELECT bool_or(is_published) INTO published FROM public.plan_versions
      WHERE id IN (OLD.plan_version_id, NEW.plan_version_id);
    IF published THEN RAISE EXCEPTION 'Published plan version features are immutable'; END IF;
  ELSE
    SELECT is_published INTO published FROM public.plan_versions
      WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.plan_version_id ELSE NEW.plan_version_id END FOR UPDATE;
    IF published THEN RAISE EXCEPTION 'Published plan version features are immutable'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  SELECT value_type INTO feature_type FROM public.features WHERE code = NEW.feature_code FOR SHARE;
  IF feature_type IS NULL THEN RAISE EXCEPTION 'Feature code is not registered'; END IF;
  IF feature_type = 'boolean' AND NEW.limit_value IS NOT NULL THEN
    RAISE EXCEPTION 'Boolean feature cannot set limit_value';
  END IF;
  IF feature_type = 'integer' AND NEW.enabled AND NEW.limit_value IS NULL THEN
    RAISE EXCEPTION 'Enabled integer feature requires limit_value';
  END IF;
  IF feature_type = 'integer' AND NOT NEW.enabled AND NEW.limit_value IS NOT NULL THEN
    RAISE EXCEPTION 'Disabled integer feature cannot set limit_value';
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER guard_plan_feature BEFORE INSERT OR UPDATE OR DELETE ON public.plan_features
  FOR EACH ROW EXECUTE FUNCTION public.guard_plan_feature();

CREATE FUNCTION public.guard_plan_template() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  published boolean;
  template_active boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.plan_version_id IS DISTINCT FROM NEW.plan_version_id THEN
    PERFORM id FROM public.plan_versions WHERE id IN (OLD.plan_version_id, NEW.plan_version_id) ORDER BY id FOR UPDATE;
    SELECT bool_or(is_published) INTO published FROM public.plan_versions
      WHERE id IN (OLD.plan_version_id, NEW.plan_version_id);
    IF published THEN RAISE EXCEPTION 'Published plan version templates are immutable'; END IF;
  ELSE
    SELECT is_published INTO published FROM public.plan_versions
      WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.plan_version_id ELSE NEW.plan_version_id END FOR UPDATE;
    IF published THEN RAISE EXCEPTION 'Published plan version templates are immutable'; END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  SELECT is_active INTO template_active FROM public.card_templates WHERE id = NEW.template_id FOR SHARE;
  IF NOT COALESCE(template_active, false) THEN
    RAISE EXCEPTION 'Plan version cannot include an unreleased template';
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER guard_plan_template BEFORE INSERT OR UPDATE OR DELETE ON public.plan_templates
  FOR EACH ROW EXECUTE FUNCTION public.guard_plan_template();

CREATE FUNCTION public.guard_plan_version() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  plan_code text;
  template_count bigint;
  inactive_count bigint;
  quota_enabled boolean;
  quota_limit bigint;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_published THEN RAISE EXCEPTION 'Plan version must be created as draft before publishing'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_published THEN RAISE EXCEPTION 'Published plan version cannot be deleted'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.id IS DISTINCT FROM NEW.id OR OLD.plan_id IS DISTINCT FROM NEW.plan_id
    OR OLD.version IS DISTINCT FROM NEW.version OR OLD.created_at IS DISTINCT FROM NEW.created_at THEN
    RAISE EXCEPTION 'Plan version identity is immutable';
  END IF;
  IF OLD.is_published THEN RAISE EXCEPTION 'Published plan version is immutable'; END IF;
  IF NEW.is_published THEN
    SELECT code INTO plan_code FROM public.plans WHERE id = NEW.plan_id FOR SHARE;
    PERFORM ct.id FROM public.plan_templates pt JOIN public.card_templates ct ON ct.id = pt.template_id
      WHERE pt.plan_version_id = NEW.id ORDER BY ct.id FOR SHARE OF ct;
    SELECT count(*), count(*) FILTER (WHERE NOT ct.is_active) INTO template_count, inactive_count
      FROM public.plan_templates pt JOIN public.card_templates ct ON ct.id = pt.template_id
      WHERE pt.plan_version_id = NEW.id;
    IF template_count < 1 THEN RAISE EXCEPTION 'Published plan version requires at least one released template'; END IF;
    IF inactive_count > 0 THEN RAISE EXCEPTION 'Published plan version cannot include unreleased templates'; END IF;
    SELECT enabled, limit_value INTO quota_enabled, quota_limit FROM public.plan_features
      WHERE plan_version_id = NEW.id AND feature_code = 'max_distinct_templates';
    IF plan_code = 'plus' AND (NOT FOUND OR NOT quota_enabled OR quota_limit IS NULL OR quota_limit <= 0 OR quota_limit > template_count) THEN
      RAISE EXCEPTION 'Published plus plan version requires valid max_distinct_templates within granted templates';
    END IF;
    IF FOUND AND quota_enabled AND (quota_limit IS NULL OR quota_limit <= 0 OR quota_limit > template_count) THEN
      RAISE EXCEPTION 'max_distinct_templates must be positive and not exceed granted templates';
    END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER guard_plan_version BEFORE INSERT OR UPDATE OR DELETE ON public.plan_versions
  FOR EACH ROW EXECUTE FUNCTION public.guard_plan_version();
