-- Loads sample-data/ (mounted at /sample-data in the db container).
-- Parents load before children, so every foreign key is checked as rows arrive.
-- This runs as the superuser, which row-level security never applies to (not even with FORCE),
-- so a single pass loads both organizations.
-- HEADER MATCH fails the load if a file's columns ever stop matching the list.

\copy organizations (id, name) FROM '/sample-data/organizations.csv' (FORMAT csv, HEADER MATCH)
\copy firms (id, organization_id, name, kind, headquarters_city, headquarters_country, founded_year, website) FROM '/sample-data/firms.csv' (FORMAT csv, HEADER MATCH)
\copy funds (id, organization_id, name, manager_firm_id, strategy, geography, vintage_year, status, target_size, currency, net_irr, net_irr_as_of) FROM '/sample-data/funds.csv' (FORMAT csv, HEADER MATCH)
\copy legal_entities (id, organization_id, name, legal_form, jurisdiction, formation_date, owned_by_organization, fund_id, fund_entity_role) FROM '/sample-data/legal_entities.csv' (FORMAT csv, HEADER MATCH)
\copy assets (id, organization_id, name, kind, strategy, sector, country, issuer_legal_entity_id) FROM '/sample-data/assets.csv' (FORMAT csv, HEADER MATCH)
\copy holdings (id, organization_id, vehicle_id, asset_id, fund_entity_id, instrument, first_investment_date, exit_date, cost_amount, commitment_amount, currency) FROM '/sample-data/holdings.csv' (FORMAT csv, HEADER MATCH)
\copy valuations (organization_id, holding_id, as_of_date, value_amount, currency) FROM '/sample-data/valuations.csv' (FORMAT csv, HEADER MATCH)
\copy people (id, organization_id, full_name, city, country) FROM '/sample-data/people.csv' (FORMAT csv, HEADER MATCH)
\copy person_relationships (id, organization_id, person_id, kind, asset_id, firm_id, title, start_year, end_year) FROM '/sample-data/person_relationships.csv' (FORMAT csv, HEADER MATCH)
\copy watches (id, organization_id, asset_id, reason, since_date) FROM '/sample-data/watches.csv' (FORMAT csv, HEADER MATCH)
\copy fx_rates (date, currency, usd_per_unit) FROM '/sample-data/fx_rates.csv' (FORMAT csv, HEADER MATCH)

-- The snapshot date. Relative dates ("last month") count from it (design.md §9).
UPDATE organizations SET data_as_of = '2026-11-01';

-- Without statistics the planner picks poor plans for the metric views (data-model.md §5.3).
ANALYZE;
