-- Indexes (docs/data-model.md §5.2).

CREATE INDEX ON funds                (organization_id, manager_firm_id);
CREATE INDEX ON funds                (organization_id, strategy, status);
CREATE INDEX ON legal_entities       (organization_id, fund_id) WHERE fund_id IS NOT NULL;
CREATE INDEX ON assets               (organization_id, kind, sector);
CREATE INDEX ON assets               (organization_id, strategy);
CREATE INDEX ON holdings             (organization_id, asset_id)       WHERE asset_id IS NOT NULL;
CREATE INDEX ON holdings             (organization_id, fund_entity_id) WHERE fund_entity_id IS NOT NULL;
CREATE INDEX ON holdings             (organization_id, vehicle_id);
CREATE INDEX ON person_relationships (organization_id, asset_id, kind) WHERE asset_id IS NOT NULL;
CREATE INDEX ON person_relationships (organization_id, firm_id, kind)  WHERE firm_id IS NOT NULL;
CREATE INDEX ON person_relationships (organization_id, person_id);
-- default sort keys for keyset pagination: (org, name, id)
CREATE INDEX ON funds  (organization_id, name, id);
CREATE INDEX ON assets (organization_id, name, id);
CREATE INDEX ON firms  (organization_id, name, id);
CREATE INDEX ON people (organization_id, full_name, id);
