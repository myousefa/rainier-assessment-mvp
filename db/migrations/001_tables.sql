-- Core tables (docs/data-model.md §5.1). Every tenant row is keyed (organization_id, id),
-- and every foreign key carries organization_id, so no row can point into another organization.

CREATE EXTENSION IF NOT EXISTS pg_trgm;    -- name suggestions (similarity)

CREATE TABLE organizations (
  id                 uuid PRIMARY KEY,
  name               text NOT NULL,
  reporting_currency char(3) NOT NULL DEFAULT 'USD',
  data_as_of         date            -- reference date for relative dates ("last month"); NULL = today
);

CREATE TABLE firms (
  organization_id      uuid NOT NULL REFERENCES organizations,
  id                   uuid NOT NULL,
  name                 text NOT NULL,
  kind                 text NOT NULL CHECK (kind IN ('manager','service_provider','bank_or_custodian','family_office','other')),
  headquarters_city    text,
  headquarters_country char(2),
  founded_year         smallint,
  website              text,
  PRIMARY KEY (organization_id, id)
);

CREATE TABLE funds (
  organization_id uuid NOT NULL REFERENCES organizations,
  id              uuid NOT NULL,
  name            text NOT NULL,
  manager_firm_id uuid NOT NULL,
  strategy        text NOT NULL CHECK (strategy IN ('venture','growth','buyout','credit','real_estate','infrastructure','secondaries')),
  geography       text CHECK (geography IN ('north_america','europe','asia_pacific','latin_america','global')),
  vintage_year    smallint,
  status          text CHECK (status IN ('raising','investing','harvesting','closed')),
  target_size     numeric(20,2),
  currency        char(3) NOT NULL,
  net_irr         numeric(7,2),              -- percent: 15.00 = 15%
  net_irr_as_of   date,
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, manager_firm_id) REFERENCES firms,
  CHECK ((net_irr IS NULL) = (net_irr_as_of IS NULL))
);

CREATE TABLE legal_entities (
  organization_id       uuid NOT NULL REFERENCES organizations,
  id                    uuid NOT NULL,
  name                  text NOT NULL,
  legal_form            text NOT NULL CHECK (legal_form IN ('corporation','limited_liability_company','limited_partnership','trust','foundation','other')),
  jurisdiction          text NOT NULL,
  formation_date        date,
  owned_by_organization boolean NOT NULL,
  fund_id               uuid,
  fund_entity_role      text CHECK (fund_entity_role IN ('primary','feeder','parallel','blocker','co_invest_vehicle')),
  is_vehicle            boolean GENERATED ALWAYS AS (owned_by_organization AND fund_id IS NULL) STORED,
  is_fund_entity        boolean GENERATED ALWAYS AS (fund_id IS NOT NULL) STORED,
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, id, is_vehicle),       -- FK target: "must be a vehicle"
  UNIQUE (organization_id, id, is_fund_entity),   -- FK target: "must be a fund entity"
  FOREIGN KEY (organization_id, fund_id) REFERENCES funds,
  CHECK ((fund_id IS NULL) = (fund_entity_role IS NULL)),
  CHECK (NOT (owned_by_organization AND fund_id IS NOT NULL))
);
CREATE UNIQUE INDEX one_primary_entity_per_fund
  ON legal_entities (organization_id, fund_id) WHERE fund_entity_role = 'primary';

CREATE TABLE assets (
  organization_id        uuid NOT NULL REFERENCES organizations,
  id                     uuid NOT NULL,
  name                   text NOT NULL,
  kind                   text NOT NULL CHECK (kind IN ('company','property','credit')),
  strategy               text NOT NULL CHECK (strategy IN ('venture','growth','buyout','credit','real_estate','infrastructure','secondaries')),
  sector                 text CHECK (sector IN ('software','fintech','healthcare','consumer','energy','industrials','robotics',
                                                'residential','industrial','office','retail')),
  country                char(2) NOT NULL,
  issuer_legal_entity_id uuid NOT NULL,
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, issuer_legal_entity_id) REFERENCES legal_entities
);

CREATE TABLE holdings (
  organization_id       uuid NOT NULL REFERENCES organizations,
  id                    uuid NOT NULL,
  vehicle_id            uuid NOT NULL,
  asset_id              uuid,
  fund_entity_id        uuid,
  instrument            text NOT NULL CHECK (instrument IN ('preferred_equity','common_equity','convertible_note','safe',
                                                            'warrant','debt','real_asset_interest','lp_interest')),
  first_investment_date date NOT NULL,
  exit_date             date,                     -- NULL = still held
  cost_amount           numeric(20,2) CHECK (cost_amount > 0),
  commitment_amount     numeric(20,2) CHECK (commitment_amount > 0),
  currency              char(3) NOT NULL,
  must_be_vehicle       boolean GENERATED ALWAYS AS (true) STORED,   -- constant side of the FK trick
  must_be_fund_entity   boolean GENERATED ALWAYS AS (true) STORED,
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, vehicle_id, must_be_vehicle)
    REFERENCES legal_entities (organization_id, id, is_vehicle),
  FOREIGN KEY (organization_id, fund_entity_id, must_be_fund_entity)
    REFERENCES legal_entities (organization_id, id, is_fund_entity),
  FOREIGN KEY (organization_id, asset_id) REFERENCES assets,
  CHECK (num_nonnulls(asset_id, fund_entity_id) = 1),                          -- exactly one target
  CHECK (asset_id IS NULL OR (cost_amount IS NOT NULL AND commitment_amount IS NULL)),
  CHECK (fund_entity_id IS NULL OR (commitment_amount IS NOT NULL AND cost_amount IS NULL)),
  CHECK (exit_date IS NULL OR exit_date >= first_investment_date)
);

CREATE TABLE valuations (
  organization_id uuid NOT NULL,
  holding_id      uuid NOT NULL,
  as_of_date      date NOT NULL,
  value_amount    numeric(20,2) NOT NULL CHECK (value_amount >= 0),
  currency        char(3) NOT NULL,             -- may differ from the holding's currency
  PRIMARY KEY (organization_id, holding_id, as_of_date),   -- also serves "latest mark" (backward scan)
  FOREIGN KEY (organization_id, holding_id) REFERENCES holdings
);

CREATE TABLE people (
  organization_id uuid NOT NULL REFERENCES organizations,
  id              uuid NOT NULL,
  full_name       text NOT NULL,
  city            text,
  country         char(2),
  PRIMARY KEY (organization_id, id)
);

CREATE TABLE person_relationships (
  organization_id uuid NOT NULL,
  id              uuid NOT NULL,
  person_id       uuid NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('founded','works_at','advises','board_member')),
  asset_id        uuid,
  firm_id         uuid,
  title           text,
  start_year      smallint,
  end_year        smallint,                     -- NULL = current
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, person_id) REFERENCES people,
  FOREIGN KEY (organization_id, asset_id)  REFERENCES assets,
  FOREIGN KEY (organization_id, firm_id)   REFERENCES firms,
  CHECK (num_nonnulls(asset_id, firm_id) = 1),
  CHECK (end_year IS NULL OR end_year >= start_year)
);

CREATE TABLE watches (
  organization_id uuid NOT NULL,
  id              uuid NOT NULL,
  asset_id        uuid NOT NULL,
  reason          text,
  since_date      date NOT NULL,
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, asset_id),
  FOREIGN KEY (organization_id, asset_id) REFERENCES assets
);

-- The only global (non-tenant) table
CREATE TABLE fx_rates (
  currency     char(3) NOT NULL,
  date         date NOT NULL,                   -- month-end
  usd_per_unit numeric(12,6) NOT NULL CHECK (usd_per_unit > 0),
  PRIMARY KEY (currency, date)
);
