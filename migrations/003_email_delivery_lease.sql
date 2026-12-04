ALTER TABLE public.email_delivery_intents ADD COLUMN lease_until timestamptz;
UPDATE public.email_delivery_intents SET lease_until=updated_at+interval '60 seconds' WHERE status='sending';
ALTER TABLE public.email_delivery_intents ADD CONSTRAINT email_intents_sending_lease_check
  CHECK ((status='sending') = (lease_until IS NOT NULL));
