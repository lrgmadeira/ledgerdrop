UPDATE conversion_jobs SET source_name='statement.pdf',error_code=NULL,
 reconciliation=CASE WHEN reconciliation IS NOT NULL THEN jsonb_build_object('page_count',(reconciliation->>'page_count')::int,'transaction_count',(reconciliation->>'transaction_count')::int,'preview_only',false) END,
 expires_at=least(expires_at,created_at+interval '30 minutes');
ALTER TABLE conversion_jobs ADD CONSTRAINT job_summary_only CHECK(source_name='statement.pdf' AND (reconciliation IS NULL OR (jsonb_typeof(reconciliation)='object' AND reconciliation - 'page_count' - 'transaction_count' - 'preview_only'='{}'::jsonb AND jsonb_typeof(reconciliation->'page_count')='number' AND jsonb_typeof(reconciliation->'transaction_count')='number' AND (NOT reconciliation ? 'preview_only' OR jsonb_typeof(reconciliation->'preview_only')='boolean'))));
CREATE INDEX conversion_jobs_expiry_idx ON conversion_jobs(expires_at);
ALTER TABLE usage_metrics ADD COLUMN event_key text UNIQUE;
UPDATE bank_landing_pages SET published=false WHERE bank_slug IN ('cgd','santander-portugal');
ALTER TABLE ad_attribution_events ADD COLUMN payment_intent text, ADD COLUMN invoice_id text, ADD COLUMN new_customer boolean, ADD COLUMN refund_cents integer;
CREATE INDEX payment_intent_idx ON ad_attribution_events(payment_intent) WHERE payment_intent IS NOT NULL;
CREATE INDEX invoice_id_idx ON ad_attribution_events(invoice_id) WHERE invoice_id IS NOT NULL;
