-- Files: a place in Slice OS for what people make and upload (docs/files.md;
-- docs/superpowers/specs/2026-12-07-files-design.md). These four tables hold the list: each
-- file, the versions kept of it, who it is shared with, and uploads that are not finished. A
-- file's bytes are not here; they are in the storage bucket, under the names in the "store"
-- columns. Adding these tables changes nobody's access and no existing record.
CREATE TABLE files (
  id TEXT PRIMARY KEY, -- 22 characters chosen at random.
  owner TEXT NOT NULL, -- A member's ID. It does not change.
  name TEXT NOT NULL,
  kind TEXT NOT NULL, -- See FileKind in src/files/rules.ts.
  version INTEGER NOT NULL, -- The newest version's number.
  bytes INTEGER NOT NULL, -- The newest version's size.
  store TEXT NOT NULL, -- The newest version's name in the bucket.
  thumb TEXT, -- A small picture's name in the bucket, for a picture.
  made_by TEXT, -- The app that made it; null for an upload.
  created_at TEXT NOT NULL,
  changed_at TEXT NOT NULL,
  changed_by TEXT NOT NULL, -- A member's ID.
  deleted_at TEXT -- Set while it waits to be removed.
);
CREATE INDEX files_owner ON files(owner, changed_at);
CREATE INDEX files_deleted ON files(deleted_at) WHERE deleted_at IS NOT NULL;
-- Every version kept of a file, the newest included.
CREATE TABLE file_versions (
  file_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  store TEXT NOT NULL, -- Its name in the bucket. A version brought back shares one.
  bytes INTEGER NOT NULL,
  at TEXT NOT NULL,
  by TEXT NOT NULL, -- A member's ID.
  PRIMARY KEY (file_id, version)
);
-- The members a file's owner shared it with. The owner has no row here.
CREATE TABLE file_shares (
  file_id TEXT NOT NULL,
  member TEXT NOT NULL, -- A member's ID.
  role TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
  by TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (file_id, member)
);
CREATE INDEX file_shares_member ON file_shares(member);
-- Uploads that are under way. A row goes when its upload is finished, cancelled or too old.
CREATE TABLE file_uploads (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL, -- Whose allowance it counts against: the file's owner.
  by TEXT NOT NULL, -- Who is uploading.
  file_id TEXT, -- Set when it replaces a file: which,
  base INTEGER, -- and from which version.
  name TEXT NOT NULL,
  bytes INTEGER NOT NULL, -- The size it said it would be.
  store TEXT NOT NULL, -- Its name in the bucket.
  upload TEXT NOT NULL, -- The bucket's own name for the unfinished upload.
  pieces TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(pieces)),
  expires_at TEXT NOT NULL
);
CREATE INDEX file_uploads_owner ON file_uploads(owner);
CREATE INDEX file_uploads_expires ON file_uploads(expires_at);
