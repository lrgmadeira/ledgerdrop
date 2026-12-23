ALTER TABLE ad_attribution_events ADD COLUMN price_variant varchar(1) CHECK (price_variant IN ('A','B')), ADD COLUMN experiment_visitor varchar(64);
ALTER TABLE checkouts ADD COLUMN price_variant varchar(1) CHECK (price_variant IN ('A','B')), ADD COLUMN quoted_cents integer;
ALTER TABLE checkouts ADD CONSTRAINT valid_entry_price CHECK (price_variant IS DISTINCT FROM 'B' OR plan <> 'PACK_50' OR (quoted_cents IS NOT NULL AND quoted_cents BETWEEN 1200 AND 1500));
CREATE FUNCTION ledgerdrop_incident() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_notify('ledgerdrop_incident',NEW.id::text);
 RETURN NEW;
END $$;
CREATE TRIGGER notify_incident AFTER INSERT ON usage_metrics
 FOR EACH ROW WHEN (NEW.metric IN ('unflagged_critical_error','privacy_failure','purge_failure','api_budget_blocked'))
 EXECUTE FUNCTION ledgerdrop_incident();
