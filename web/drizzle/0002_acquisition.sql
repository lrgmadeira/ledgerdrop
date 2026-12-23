ALTER TABLE bank_landing_pages ADD COLUMN country varchar(2), ADD COLUMN currency varchar(3), ADD COLUMN preset text;
ALTER TABLE guest_sessions ADD COLUMN attribution_id uuid;
ALTER TABLE checkouts ADD COLUMN subscription_id text UNIQUE;
ALTER TABLE ad_attribution_events ADD COLUMN event_key text UNIQUE, ADD COLUMN kind text,
 ADD COLUMN country varchar(2), ADD COLUMN locale text, ADD COLUMN landing_bank_slug text,
 ADD COLUMN term text, ADD COLUMN gclid text, ADD COLUMN revenue_cents integer, ADD COLUMN tax_cents integer,
 ADD COLUMN llm_usd_nano bigint, ADD COLUMN model text, ADD COLUMN input_tokens integer,
 ADD COLUMN cached_tokens integer, ADD COLUMN output_tokens integer;
CREATE INDEX attribution_session_idx ON ad_attribution_events(guest_session_id,created_at);
CREATE INDEX attribution_report_idx ON ad_attribution_events(country,landing_bank_slug,campaign);
