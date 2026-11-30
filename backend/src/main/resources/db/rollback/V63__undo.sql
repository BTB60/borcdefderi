-- Manual rollback of V63 (with deleting the V63 row from flyway_schema_history). Video stories lose their video;
-- the files under UPLOAD_DIR/ad-stories/ can then be deleted by hand.
ALTER TABLE ad_stories DROP COLUMN IF EXISTS video_size;
ALTER TABLE ad_stories DROP COLUMN IF EXISTS video_file;
