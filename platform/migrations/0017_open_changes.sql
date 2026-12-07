-- Pages open to people outside Slice: how many changes people who are not signed in have sent to
-- each app's server code under /api/open/, one row per app and day (docs/member-apps.md, "Pages
-- open to people outside Slice"). It is what stops one app taking more than its daily limit, and
-- holds a count only: nothing about who sent a change or what it said. Adding this table changes
-- nobody's access and no existing record.
CREATE TABLE open_changes (
  app_id TEXT NOT NULL,
  day TEXT NOT NULL, -- The UTC date, as YYYY-MM-DD.
  times INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (app_id, day)
);
