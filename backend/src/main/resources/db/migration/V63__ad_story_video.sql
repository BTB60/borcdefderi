-- Reklam hekayələri: a story may be a video (MP4) instead of a picture. The video file is kept under UPLOAD_DIR
-- (ad-stories/), the picture, if any, stays in the database and is used as the cover in the circle.
-- Additive only: existing picture stories keep working unchanged. Rollback: db/rollback/V63__undo.sql.
ALTER TABLE ad_stories ADD COLUMN video_file VARCHAR(120);
ALTER TABLE ad_stories ADD COLUMN video_size BIGINT;
