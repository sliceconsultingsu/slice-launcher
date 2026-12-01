-- Client projects: the work for one client in one semester, and the team on it
-- (docs/membership.md). Adding this table changes nobody's access and no existing record.
-- A person's positions are kept in their own member document and need no table.

-- One row per project, holding a JSON document like app_settings does.
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  document TEXT NOT NULL CHECK (json_valid(document)) -- See Project in src/membership/contracts.ts.
);
