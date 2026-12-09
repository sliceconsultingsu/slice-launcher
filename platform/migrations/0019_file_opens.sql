-- Open with: a person hands one file in Files to one member app (docs/files.md;
-- docs/superpowers/specs/2026-12-08-file-editors-design.md). These two tables hold what was
-- handed over, and which unfinished uploads an app's page started. Nothing here says what an app
-- may do with a file: that is the person's own role on it, worked out on every request.
-- Adding these tables changes nobody's access and no existing record.
CREATE TABLE file_opens (
  file_id TEXT NOT NULL,
  app TEXT NOT NULL, -- A member app's ID.
  member TEXT NOT NULL, -- The person who handed it over, and the only one it is held for.
  at TEXT NOT NULL, -- When it was first handed over.
  used_at TEXT NOT NULL, -- The last day the app used it. It lapses 30 days after.
  PRIMARY KEY (file_id, app, member)
);
CREATE INDEX file_opens_used ON file_opens(used_at);
-- Uploads an app's page started, so only that app, for that person, can finish them.
CREATE TABLE file_app_uploads (
  upload TEXT PRIMARY KEY, -- file_uploads.id
  app TEXT NOT NULL,
  member TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX file_app_uploads_at ON file_app_uploads(at);
