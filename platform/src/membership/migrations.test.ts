import { readFile } from "node:fs/promises";
import { beforeAll, afterAll, expect, it } from "vitest";
import { unstable_splitSqlQuery } from "wrangler";
import { database, migrate } from "../../tests/database";
import { Repository } from "./repository";
import { enroll } from "./domain";
let fresh: Awaited<ReturnType<typeof database>>;
let prior: Awaited<ReturnType<typeof database>>;
beforeAll(async () => {
  fresh = await database();
  prior = await database();
}, 30_000);
afterAll(async () => {
  await fresh?.runtime.dispose();
  await prior?.runtime.dispose();
});
it("migrates an empty D1 database", async () => {
  const files = await migrate(fresh.db);
  const initial = await new Repository(fresh.db).load();
  expect(initial).toMatchObject({
    revision: 0,
    ownerClaimed: false,
    members: [],
    levels: [{ id: "member" }],
  });
  expect(
    (await fresh.db.prepare("SELECT name FROM d1_migrations ORDER BY name").all()).results.map(
      (row: { name: string }) => row.name,
    ),
  ).toEqual(files);
});
it("upgrades the frozen prior schema without losing existing members or audit history", async () => {
  const { db } = prior;
  const sql = await readFile(
    new URL("../../tests/fixtures/prior-membership.sql", import.meta.url),
    "utf8",
  );
  await db.batch(unstable_splitSqlQuery(sql).map((statement) => db.prepare(statement)));
  await db
    .prepare(
      "CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)",
    )
    .run();
  await db.prepare("INSERT INTO d1_migrations(name) VALUES ('0001_membership.sql')").run();
  const repo = new Repository(db);
  const initial = await repo.load();
  const enrolled = enroll(
    initial,
    { email: "prior@example.test", subject: "prior-verified-subject", emailManaged: true },
    { id: "prior-member", now: "2026-10-04T12:00:00Z" },
  );
  if (!enrolled.audit) throw new Error("Expected enrollment audit");
  await repo.commit(initial, { ...enrolled, audit: enrolled.audit });
  const before = await repo.load();
  const audit = await repo.history();
  // Code is released before its migration is applied: until then every app is private and
  // empty, and saving an app's settings is refused rather than failing the whole request.
  expect(before.apps).toEqual([]);
  await expect(
    repo.commit(before, {
      state: {
        ...before,
        revision: before.revision + 1,
        apps: [{ id: "alumni", visibility: "public", managers: [], people: [] }],
      },
      audit: { ...audit[0], id: "too-early" },
    }),
  ).rejects.toMatchObject({ status: 503 });
  expect(await repo.load()).toEqual(before);
  // The same holds for member apps: none exist, and creating one is refused, until its tables do.
  expect(before.memberApps).toEqual([]);
  await expect(
    repo.commit(before, {
      state: {
        ...before,
        revision: before.revision + 1,
        memberApps: [
          {
            id: "notes",
            name: "Notes",
            description: "Shared notes.",
            powers: [],
            createdBy: "prior-member",
            createdAt: "2026-11-19T12:00:00Z",
            live: null,
            latest: 0,
            publicApproved: false,
            publicRequestedBy: null,
            deletedAt: null,
            database: null,
            preview: null,
          },
        ],
      },
      audit: { ...audit[0], id: "too-early-app" },
    }),
  ).rejects.toMatchObject({ status: 503 });
  expect(await repo.load()).toEqual(before);
  // And for projects: none exist, and saving one is refused, until its table does.
  expect(before.projects).toEqual([]);
  await expect(
    repo.commit(before, {
      state: {
        ...before,
        revision: before.revision + 1,
        projects: [{ id: "p1", client: "Northwind", semester: "Fall 2026", team: [] }],
      },
      audit: { ...audit[0], id: "too-early-project" },
    }),
  ).rejects.toMatchObject({ status: 503 });
  expect(await repo.load()).toEqual(before);
  const files = await migrate(db);
  expect(await repo.load()).toEqual(before);
  expect(await repo.history()).toEqual(audit);
  await migrate(db);
  expect(
    (await db.prepare("SELECT name FROM d1_migrations ORDER BY name").all()).results.map(
      (row: { name: string }) => row.name,
    ),
  ).toEqual(files);
});
it("loads app settings and no member apps while only the member apps tables are missing", async () => {
  // The state between the release of member apps and its migration: 0010 applied, 0011 not.
  const partial = await database();
  try {
    const { db } = partial;
    await migrate(db);
    await db.batch([
      db.prepare("DROP TABLE member_apps"),
      db.prepare("DROP TABLE member_app_versions"),
      db.prepare(
        `INSERT INTO app_settings(id, document) VALUES ('alumni', '{"id":"alumni","visibility":"public","managers":[],"people":[]}')`,
      ),
    ]);
    const state = await new Repository(db).load();
    expect(state.memberApps).toEqual([]);
    expect(state.apps).toEqual([{ id: "alumni", visibility: "public", managers: [], people: [] }]);
  } finally {
    await partial.runtime.dispose();
  }
});
it("loads everything else and no projects while only the projects table is missing", async () => {
  // The state between the release of projects and its migration: 0012 applied, 0013 not.
  const partial = await database();
  try {
    const { db } = partial;
    await migrate(db);
    await db.batch([
      db.prepare("DROP TABLE projects"),
      db.prepare(
        `INSERT INTO app_settings(id, document) VALUES ('alumni', '{"id":"alumni","visibility":"public","managers":[],"people":[]}')`,
      ),
    ]);
    const repo = new Repository(db);
    const state = await repo.load();
    expect(state.projects).toEqual([]);
    expect(state.apps).toEqual([{ id: "alumni", visibility: "public", managers: [], people: [] }]);
    expect(state.levels).toMatchObject([{ id: "member" }]);
  } finally {
    await partial.runtime.dispose();
  }
});
it("does not hide a database failure that is not a missing table", async () => {
  const failing = {
    prepare: () => ({ bind: () => ({}) }),
    batch: async () => {
      throw new Error("D1_ERROR: database is locked");
    },
  };
  await expect(new Repository(failing as never).load()).rejects.toThrow("database is locked");
});
