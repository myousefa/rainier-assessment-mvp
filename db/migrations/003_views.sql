-- Derived facts (docs/data-model.md §5.3). The query compiler depends only on these column names.

-- Latest month-end rate on or before a date (handles off-cycle marks like 2026-02-27)
CREATE FUNCTION usd_per_unit(ccy char(3), on_date date) RETURNS numeric
LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN ccy = 'USD' THEN 1::numeric ELSE
    (SELECT r.usd_per_unit FROM fx_rates r
      WHERE r.currency = ccy AND r.date <= on_date
      ORDER BY r.date DESC LIMIT 1) END
$$;

-- One row per holding: its latest mark, converted to the holding's currency if needed.
-- security_invoker = true so the caller's RLS applies through the view.
CREATE VIEW holding_metrics WITH (security_invoker = true) AS
SELECT h.organization_id,
       h.id                                  AS holding_id,
       h.vehicle_id, h.asset_id, h.fund_entity_id,
       (h.exit_date IS NULL)                 AS is_active,
       lm.as_of_date                         AS latest_mark_date,     -- NULL = never valued
       lm.amount                             AS latest_mark_amount,   -- in the holding's currency
       lm.amount / NULLIF(h.cost_amount, 0)  AS multiple_of_cost
FROM holdings h
LEFT JOIN LATERAL (
  SELECT v.as_of_date,
         CASE WHEN v.currency = h.currency THEN v.value_amount
              ELSE round(v.value_amount * usd_per_unit(v.currency, v.as_of_date)
                                        / usd_per_unit(h.currency, v.as_of_date), 2)
         END AS amount
  FROM valuations v
  WHERE v.organization_id = h.organization_id AND v.holding_id = h.id
  ORDER BY v.as_of_date DESC
  LIMIT 1
) lm ON true;

-- One row per asset the org has ever held directly.
-- Cross-holding sums use one FX rate (as of the org's data_as_of) for both
-- legs, so the multiple is FX-neutral within a currency. Unvalued holdings
-- are left out of both legs of the multiple.
CREATE VIEW asset_metrics WITH (security_invoker = true) AS
SELECT hm.organization_id,
       hm.asset_id,
       bool_or(hm.is_active)                                           AS is_held,
       min(h.first_investment_date)                                    AS first_investment_date,  -- incl. exited
       max(hm.latest_mark_date) FILTER (WHERE hm.is_active)            AS latest_mark_date,
       sum(h.cost_amount * fx.rate)        FILTER (WHERE hm.is_active) AS cost_usd,
       sum(hm.latest_mark_amount * fx.rate) FILTER (WHERE hm.is_active) AS latest_value_usd,
       sum(hm.latest_mark_amount * fx.rate) FILTER (WHERE hm.is_active)
         / NULLIF(sum(h.cost_amount * fx.rate)
                    FILTER (WHERE hm.is_active AND hm.latest_mark_amount IS NOT NULL), 0)
                                                                       AS multiple_of_cost
FROM holding_metrics hm
JOIN holdings h       ON h.organization_id = hm.organization_id AND h.id = hm.holding_id
JOIN organizations o  ON o.id = hm.organization_id
CROSS JOIN LATERAL (SELECT usd_per_unit(h.currency, coalesce(o.data_as_of, current_date)) AS rate) fx
WHERE hm.asset_id IS NOT NULL
GROUP BY hm.organization_id, hm.asset_id;
