-- What is counted inside an app: how often each of its screens is shown and how often each
-- thing the app counts for itself happens, one row per person, app, day and name
-- (docs/membership.md, "App use"). The people who run an app are shown totals and how many
-- people, never who. Adding this table changes nobody's access and no existing record.
CREATE TABLE app_counts (
  member_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  day TEXT NOT NULL, -- The UTC date, as YYYY-MM-DD.
  kind TEXT NOT NULL CHECK (kind IN ('screen', 'event')),
  name TEXT NOT NULL, -- The screen's name, or the name the app's app.json gives what it counts.
  times INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (member_id, app_id, day, kind, name)
);
CREATE INDEX app_counts_by_app ON app_counts (app_id, day);
