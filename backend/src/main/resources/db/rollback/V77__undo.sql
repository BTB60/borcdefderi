-- Manual rollback of V77 (with deleting the V77 row from flyway_schema_history).
ALTER TABLE stores DROP COLUMN IF EXISTS card_level_designs;
DROP TABLE IF EXISTS card_artworks;
