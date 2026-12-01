-- App use: how often each person opens each app and how long they actively use it, one row per
-- person, app and day (docs/membership.md, "App use"). It is shown only to the person it is
-- about. Adding this table changes nobody's access and no existing record.
CREATE TABLE app_usage (
  member_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  day TEXT NOT NULL, -- The UTC date, as YYYY-MM-DD.
  opens INTEGER NOT NULL DEFAULT 0, -- Times the app was opened as a page that day.
  seconds INTEGER NOT NULL DEFAULT 0, -- Seconds the person was active in it that day.
  last_seen TEXT NOT NULL, -- When it was last opened or reported as in use; time is counted from here.
  PRIMARY KEY (member_id, app_id, day)
);
