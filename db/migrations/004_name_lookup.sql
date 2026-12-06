-- Name lookup (docs/data-model.md §5.4).

-- Lowercase, punctuation to single spaces, then drop one trailing legal-form word.
-- "Acme Robotics, Inc." -> "acme robotics"    "Alder Holdings II LLC" -> "alder holdings ii"
-- "Alder Quarry LP" and "Alder Quarry Trust" -> both "alder quarry", so "Alder Quarry" is ambiguous.
CREATE FUNCTION normalize_name(n text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT regexp_replace(
           btrim(regexp_replace(lower(n), '[^[:alnum:]]+', ' ', 'g')),
           ' (inc|llc|l p|lp|ltd|limited|gmbh|sas|ab|b v|scsp|ltda|trust|foundation)$', '')
$$;

-- The normalized name is a stored column that Postgres fills in on every write,
-- with one index per table for exact and prefix matches.
ALTER TABLE firms          ADD COLUMN name_norm text GENERATED ALWAYS AS (normalize_name(name))      STORED;
ALTER TABLE funds          ADD COLUMN name_norm text GENERATED ALWAYS AS (normalize_name(name))      STORED;
ALTER TABLE assets         ADD COLUMN name_norm text GENERATED ALWAYS AS (normalize_name(name))      STORED;
ALTER TABLE legal_entities ADD COLUMN name_norm text GENERATED ALWAYS AS (normalize_name(name))      STORED;
ALTER TABLE people         ADD COLUMN name_norm text GENERATED ALWAYS AS (normalize_name(full_name)) STORED;
CREATE INDEX ON firms          (organization_id, name_norm text_pattern_ops);
CREATE INDEX ON funds          (organization_id, name_norm text_pattern_ops);
CREATE INDEX ON assets         (organization_id, name_norm text_pattern_ops);
CREATE INDEX ON legal_entities (organization_id, name_norm text_pattern_ops);
CREATE INDEX ON people         (organization_id, name_norm text_pattern_ops);

-- An issuer's legal name leads to its asset ("Acme Robotics, Inc." -> Acme Robotics)
CREATE INDEX ON assets (organization_id, issuer_legal_entity_id);
