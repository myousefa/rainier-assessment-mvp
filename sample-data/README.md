# Rainier take-home dataset

This is synthetic data for the Record Filtering System take-home. Every name is invented.

Use it as much or as little as you like. You may change it, extend it, or replace it. You design the schema; these files only show the kind of data the Library holds.

## Conventions

1. Every file is CSV with a header row, encoded as UTF-8.
2. An empty cell means the value is unknown.
3. Every `id` is a UUID. Columns ending in `_id` refer to the `id` of another file. A valuation has no `id` of its own: its holding and date identify it.
4. Every record except exchange rates belongs to one organization through `organization_id`.
5. Dates use the ISO format `YYYY-MM-DD`.
6. Amounts are in the currency named on the same row.
7. Percentages are numbers, so `15.0` means 15%.
8. The data is a snapshot taken on 2026-11-01. The latest valuations are for 2026-09-30.

## Files

| File | One row is |
|---|---|
| `organizations.csv` | a Rainier customer |
| `firms.csv` | a firm. `kind` is manager, service_provider, bank_or_custodian, family_office, or other. |
| `funds.csv` | a fund, managed by one firm through `manager_firm_id`. `net_irr` is the fund's reported net internal rate of return, as of `net_irr_as_of`. `target_size` is in `currency`. |
| `legal_entities.csv` | a legal entity. A row with `owned_by_organization = true` and no `fund_id` is one of the organization's vehicles. A row with a `fund_id` is one of that fund's legal entities, with its `fund_entity_role`. Other rows are outside entities, such as asset issuers. |
| `assets.csv` | an asset. `kind` is company, property, or credit. `issuer_legal_entity_id` names its issuer. |
| `holdings.csv` | one vehicle's holding of an asset (`asset_id`) or of a fund's legal entity (`fund_entity_id`). A holding with an `exit_date` is no longer held. `cost_amount` applies to asset holdings and `commitment_amount` to fund holdings. |
| `valuations.csv` | one valuation, or mark, of an asset holding on `as_of_date`, in `currency`. |
| `people.csv` | a person the organization tracks. |
| `person_relationships.csv` | one relationship between a person and an asset or a firm. `kind` is founded, works_at, advises, or board_member. A relationship with no `end_year` is current. |
| `watches.csv` | an asset the organization watches without holding it. |
| `fx_rates.csv` | the month-end exchange rate of one currency, in US dollars per unit. |
