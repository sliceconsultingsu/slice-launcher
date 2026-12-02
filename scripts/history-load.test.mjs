import assert from "node:assert/strict";
import { test } from "node:test";
import { build, nameKey, parseCsv, records, termOf, toSql } from "./history-load.mjs";

// Every name and address here is made up.
test("reads quoted cells, doubled quotes, commas, line breaks and a missing last line break", () => {
  assert.deepEqual(parseCsv('a,"b, c","say ""hi"""\r\n"two\nlines",,\n\n,,\nlast'), [
    ["a", "b, c", 'say "hi"'],
    ["two\nlines", "", ""],
    ["last"],
  ]);
  assert.deepEqual(parseCsv(""), []);
  assert.deepEqual(records('\uFEFF"Name ","Year"\n" Ana ",2024\nMax'), [
    { Name: "Ana", Year: "2024" },
    { Name: "Max", Year: "" },
  ]);
});

test("matches names and orders semesters by the same rules as Slice OS", () => {
  assert.equal(nameKey("  José  Núñez-Example, Jr. "), "jose nunez example jr");
  assert.equal(nameKey("Max O'Example"), "max o example");
  assert.equal(termOf("Spring 2026"), 4052);
  assert.equal(termOf("Fall 2025"), 4051);
  assert.equal(termOf("Summer 2025"), null);
});

const roster = "https://drive.example/roster";
const files = {
  "membership-2026-2027.csv":
    "Academic year,Name as recorded,Documented activity status,Project position,Source tab,Master roster\n" +
    `2026–27,Ana Example,Active,PM,Individual Information,${roster}\n`,
  "complete-roster-2026-2027.csv":
    "Contact Information — Name,SYR Email,Individual Information — Name,Position,Instagram (optional),Instagram (optional) link target\n" +
    "Ana Example,ana@example.test,Ana Example,PM,@ana,https://instagram.example/ana\n" +
    ",,Sam O'Example,Consultant,,\n" +
    ",,Riley Away,N/A Inactive,,\n" +
    ",,,,,\n",
  "team-assignments.csv":
    "Semester,Client,Name as recorded,Team role,Drive source\n" +
    "Fall 2026,Example Client,Ana Example,Project manager,https://drive.example/teams\n" +
    "Fall 2026,Example Client,Sam O'Example,Junior project manager,https://drive.example/teams\n" +
    "Fall 2026,Example Client,,Team member,https://drive.example/teams\n" +
    "Fall 2026,,Ana Example,Team member,https://drive.example/teams\n",
  "fall-2026-team-assignments.csv":
    "As of,Project,Name,Assigned role,Location,Source\n" +
    "2026-02-03,Spring Client,Ana Example,Team member,Slide 2,https://drive.example/deck\n",
  "notes.md": "No heading here.",
};

test("builds one person per name, a roster entry per year, and seats with Slice's team roles", () => {
  const { tables, report } = build(files);
  assert.deepEqual(
    tables.history_people.map((person) => [
      person.name,
      person.name_key,
      /^h[0-9a-f]{12}$/.test(person.id),
    ]),
    [
      ["Ana Example", "ana example", true],
      ["Riley Away", "riley away", true],
      ["Sam O'Example", "sam o example", true],
    ],
  );
  assert.deepEqual(
    tables.history_roster.map((row) => [
      row.name_as_recorded,
      row.academic_year,
      row.year_start,
      row.project_position,
      row.source_url,
    ]),
    [
      ["Ana Example", "2026–27", 2026, "PM", roster],
      ["Sam O'Example", "2026–27", 2026, "Consultant", roster],
      // Being inactive is a person's standing: it is kept with the details, for admins only.
      ["Riley Away", "2026–27", 2026, null, roster],
    ],
  );
  assert.equal(tables.history_details[2].activity_status, "N/A Inactive");
  const [ana] = tables.history_details;
  assert.equal(ana.school_email, "ana@example.test");
  assert.equal(ana.instagram, "https://instagram.example/ana");
  assert.equal(ana.activity_status, "Active");
  assert.deepEqual(
    tables.history_seats.map((seat) => [
      seat.semester,
      seat.term,
      seat.client,
      seat.client_key,
      seat.role_kind,
      seat.as_of,
    ]),
    [
      ["Fall 2026", 4053, "Example Client", "example client", "pm", null],
      ["Fall 2026", 4053, "Example Client", "example client", "junior-pm", null],
      ["Spring 2026", 4052, "Spring Client", "spring client", "member", "2026-02-03"],
    ],
  );
  assert.deepEqual(tables.history_notes, [
    { slug: "notes", title: "notes", body: "No heading here." },
  ]);
  assert.ok(report.includes("history_people: 3 rows"));
  // The same files give the same IDs, so an app can keep one.
  assert.deepEqual(build(files).tables.history_people, tables.history_people);
});

test("refuses files it cannot place in time or trace to a source", () => {
  assert.throws(
    () =>
      build({
        "projects-by-semester.csv":
          "Semester,Client or project as recorded,Evidence,Drive folder\nAutumn 2025,Example,,x\n",
      }),
    /"Autumn 2025" is not a semester/,
  );
  assert.throws(
    () =>
      build({
        "fall-2026-team-assignments.csv":
          "As of,Project,Name,Assigned role,Location,Source\nlast week,Example,Ana,PM,,x\n",
      }),
    /is not a semester/,
  );
  assert.throws(
    () => build({ "complete-roster-2026-2027.csv": "Contact Information — Name\nAna Example\n" }),
    /no link is recorded for the 2026–27 roster/,
  );
  assert.throws(
    () => build({ "alumni.csv": "Name,Basis for inclusion,Source link\nAna Example,Listed,\n" }),
    /a row has no source link/,
  );
  assert.throws(
    () => build({ "complete-alumni-contact-book.csv": "Name,Grad Year\nAna Example,2024\n" }),
    /needs alumni\.csv/,
  );
});

test("writes SQL that empties every table first and keeps a quote in a name harmless", () => {
  const { tables } = build(files);
  const sql = toSql(tables, { source: "it's made up", now: new Date("2026-12-01T12:00:00Z") });
  const lines = sql.trim().split(";\n");
  assert.equal(lines[0], "DELETE FROM history_tables");
  assert.equal(lines[8], "DELETE FROM history_people");
  assert.match(lines[9], /^INSERT INTO history_people \(id, name, name_key\) VALUES/);
  assert.match(sql, /'Sam O''Example'/);
  assert.match(sql, /NULL/);
  assert.match(
    sql,
    /INSERT INTO history_loads \(loaded_at, source, row_count\) VALUES \('2026-12-01T12:00:00.000Z', 'it''s made up', 13\);\n$/,
  );
  // Long tables are written a few rows at a time.
  const many = {
    ...tables,
    history_people: Array.from({ length: 60 }, (_, n) => ({
      id: `h${n}`,
      name: `P ${n}`,
      name_key: `p ${n}`,
    })),
  };
  assert.equal(toSql(many, { source: "x" }).match(/INSERT INTO history_people/g).length, 3);
});
