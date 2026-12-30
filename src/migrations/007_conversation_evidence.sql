ALTER TABLE engram_items ADD COLUMN source_uuid TEXT REFERENCES archive_sources(uuid);
ALTER TABLE engram_items ADD COLUMN source_quote TEXT;
ALTER TABLE engram_items ADD COLUMN source_turn INTEGER;
