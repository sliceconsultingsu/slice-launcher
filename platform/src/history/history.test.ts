import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { unstable_splitSqlQuery } from "wrangler";
import { database, migrate } from "../../tests/database";
import {
  answerHistory,
  askedAt,
  currentMembers,
  HISTORY_PAGE,
  HistoryError,
  nameKey,
  readHistory,
  termOf,
} from "./history";
import type { HistoryAsk, HistoryReader } from "./history";
import { askedBy } from "./tool";

// Everything here is made up. The files are shaped like the ones the loader reads
// (scripts/history-load.mjs), so the test covers the whole path: files, loader, tables, answers.
const DECK = "https://drive.example/deck";
const ROSTER_24 = "https://drive.example/roster-24";
const ROSTER_25 = "https://drive.example/roster-25";
const csv = (...lines: string[][]) =>
  lines.map((cells) => cells.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\n");
const crowd = Array.from({ length: 55 }, (_, n) => `Crowd Person${String(n).padStart(2, "0")}`);
const files: Record<string, string> = {
  "SKILL.md": "---\nname: History\n---\nNot loaded.",
  "organization-history.md": "# Slice history\n\nMade-up founding story.",
  "membership-2024-2026.csv": csv(
    [
      "Academic year",
      "Name as recorded",
      "Documented activity status",
      "Project position",
      "Source tab",
      "Master roster",
    ],
    ["2024–25", "Ana Example", "Active", "", "Individual Information", ROSTER_24],
    ["2025–26", "Ana Example", "Active", "PM", "Individual Information", ROSTER_25],
    ["2025–26", "Only Listed", "Inactive", "N/A Inactive", "Contact Information", ROSTER_25],
    ...crowd.map((name) => [
      "2025–26",
      name,
      "Active",
      "Consultant",
      "Individual Information",
      ROSTER_25,
    ]),
  ),
  "membership-starts.csv": csv(
    ["Name", "Semester joined as recorded", "Roster year", "Source"],
    ["Ana Example", "Fall 2024", "2025–26", ROSTER_25],
  ),
  "complete-roster-2024-2025.csv": csv(
    [
      "Contact Information — Name",
      "SYR Email",
      "Phone #",
      "Individual Information — Name",
      "Activity Status",
      "Grade",
    ],
    ["Ana Example", "ana@example.test", "555-0100", "Ana Example", "Active", "Junior"],
    ["José Núñez-Example", "jose@example.test", "555-0101", "", "", ""],
  ),
  "complete-roster-2025-2026.csv": csv(
    [
      "Contact Information — Name",
      "SYR Email",
      "Phone #",
      "LinkedIn",
      "LinkedIn link target",
      "Individual Information — Name",
      "Activity Status",
      "Project Position",
      "Semester Joined",
    ],
    [
      "Ana Example",
      "ana@example.test",
      "555-0100",
      "Ana",
      "https://linkedin.example/ana",
      "Ana Example",
      "Active",
      "PM",
      "",
    ],
    ["Ana Example", "", "", "", "", "", "", "", ""],
    [
      "Max O'Example",
      "max@example.test",
      "555-0102",
      "",
      "",
      "Max O'Example",
      "Abroad",
      "Consultant",
      "Spring 2025",
    ],
    ["Sam Twin", "", "", "", "", "", "", "", ""],
  ),
  "alumni.csv": csv(
    [
      "Name",
      "Basis for inclusion",
      "Listed graduation year or expected graduation term",
      "Other name in source",
      "Alumni contact email",
      "Company",
      "Role",
      "Semester Joined",
      "Source",
      "Source link",
      "Additional evidence",
      "Additional source link",
    ],
    [
      "Riley Graduate",
      "Listed alumnus/alumna",
      "2024",
      "Riles",
      "riley@example.test",
      "Example Co",
      "Analyst",
      "Fall 2021",
      "Alumni book",
      "https://drive.example/alumni | https://drive.example/other",
      "Cords list",
      "https://drive.example/cords",
    ],
    [
      "José Núñez-Example",
      "Likely alumnus/alumna",
      "Spring 2025",
      "",
      "",
      "",
      "",
      "",
      "Roster",
      ROSTER_24,
      "",
      "",
    ],
  ),
  "complete-alumni-contact-book.csv": csv(
    ["Name", "Company", "Role", "Industry", "Email ", "LinkedIn ", "Grad Year", "Date updated "],
    [
      "Riley Graduate",
      "Example Co",
      "Analyst",
      "Finance",
      "riley@example.test",
      "https://linkedin.example/riley",
      "2024",
      "April 1, 2025",
    ],
    ["Book Only", "Other Co", "Lead", "Sales", "", "", "2023", "April 1, 2025"],
  ),
  "early-leadership.csv": csv(
    [
      "Semester",
      "Body",
      "Office",
      "Name as listed",
      "Identity detail",
      "Drive source",
      "Slide",
      "Source link",
    ],
    [
      "Fall 2023",
      "Executive Board",
      "President",
      "Riley Graduate",
      "First name on slide",
      "Training",
      "Slide 3",
      DECK,
    ],
  ),
  "leadership-by-semester.csv": csv(
    ["Semester", "Body", "Office", "Name as recorded", "Leadership source"],
    ["Fall 2025", "Executive Board", "President", "Ana Example", ROSTER_25],
    ["Fall 2025", "Executive Council", "Treasurer", "Max O'Example", ROSTER_25],
  ),
  "projects-by-semester.csv": csv(
    ["Semester", "Client or project as recorded", "Evidence", "Drive folder"],
    ["Fall 2025", "Example Client", "Project folder", "https://drive.example/client"],
    ["Spring 2024", "Example Client — Research", "", "https://drive.example/client-24"],
    ["Fall 2025", "Other Org", "Project folder", "https://drive.example/other-org"],
  ),
  "early-project-teams.csv": csv(
    [
      "Semester",
      "Client or project as listed",
      "Role",
      "Name as listed",
      "Drive source",
      "Slide",
      "Source link",
    ],
    [
      "Fall 2023",
      "Example Client",
      "Project Manager",
      "Riley Graduate",
      "Meeting",
      "Slide 9",
      DECK,
    ],
  ),
  "spring-2024-project-managers.csv": csv(
    ["Semester", "Project as listed", "Role", "Name as listed", "Drive source", "Source link"],
    [
      "Spring 2024",
      "Research– Example Client",
      "Project Manager listed in project description",
      "Riley Graduate",
      "Descriptions",
      DECK,
    ],
  ),
  "spring-2024-charters-and-team-credits.csv": csv(
    [
      "Semester",
      "Client or project",
      "Source role",
      "Name as listed",
      "Drive source",
      "Source link",
    ],
    [
      "Spring 2024",
      "Example Client",
      "Credited on final presentation",
      "Ana Example",
      "Final deck",
      DECK,
    ],
  ),
  "team-assignments.csv": csv(
    ["Semester", "Client", "Name as recorded", "Team role", "Drive source"],
    ["Fall 2025", "Example Client", "Max O'Example", "Team member", "https://drive.example/teams"],
    [
      "Fall 2025",
      "Example Client",
      "Ana Example",
      "Project manager",
      "https://drive.example/teams",
    ],
    [
      "Fall 2025",
      "Example Client",
      "Sam Twin",
      "Junior project manager",
      "https://drive.example/teams",
    ],
    ["Fall 2025", "Other Org", "Only Listed", "PM", "https://drive.example/teams"],
  ),
  "fall-2026-team-assignments.csv": csv(
    ["As of", "Project", "Name", "Assigned role", "Location", "Source"],
    ["2026-09-29", "Example Client", "Ana Example", "Project manager", "Slide 18", DECK],
  ),
  "roster-leadership-tables.csv": csv(
    ["Roster year", "Source row", "Column A", "Column B", "Column C"],
    ["2025–26", "4", "President", "Ana Example", ""],
  ),
  "something-new.csv": csv(["A"], ["1"]),
};

type Loader = {
  build(files: Record<string, string>): {
    tables: Record<string, Record<string, unknown>[]>;
    report: string[];
  };
  toSql(tables: unknown, options: { source: string; now?: Date }): string;
};
const loaderAt = new URL("../../../scripts/history-load.mjs", import.meta.url).href;

let empty: Awaited<ReturnType<typeof database>>;
let fixture: Awaited<ReturnType<typeof database>>;
let report: string[];
const members = [
  { id: "ana-member", name: "Ana Example" },
  { id: "sam-1", name: "Sam Twin" },
  { id: "sam-2", name: "Sam Twin" },
  { id: "new-member", name: "Member" },
];
const member = { members, details: "none" as const };
const offered = { members, details: "offered" as const };
const admin = { members, details: "all" as const };
const ask = (question: HistoryAsk, reader: HistoryReader = member) =>
  readHistory(fixture.db, question, reader);

beforeAll(async () => {
  empty = await database();
  fixture = await database();
  await migrate(fixture.db);
  const loader = (await import(/* @vite-ignore */ loaderAt)) as Loader;
  const built = loader.build(files);
  report = built.report;
  const sql = loader.toSql(built.tables, {
    source: "made-up files",
    now: new Date("2026-12-01T12:00:00Z"),
  });
  // Loaded twice: a load replaces what was there.
  for (let time = 0; time < 2; time++)
    await fixture.db.batch(unstable_splitSqlQuery(sql).map((line) => fixture.db.prepare(line)));
}, 60_000);
afterAll(async () => {
  await empty?.runtime.dispose();
  await fixture?.runtime.dispose();
});

describe("before any history is loaded", () => {
  it("says there is none, whether or not the tables exist yet", async () => {
    const nothing = { loaded: null, people: 0, alumni: 0, years: [], terms: [], notes: [] };
    expect(await readHistory(empty.db, { about: "overview" }, member)).toEqual(nothing);
    await expect(readHistory(empty.db, { about: "alumni" }, member)).rejects.toMatchObject({
      status: 404,
    });
    await migrate(empty.db);
    expect(await readHistory(empty.db, { about: "overview" }, member)).toEqual(nothing);
    expect(await answerHistory(empty.db, () => ({ about: "notes" }), member)).toEqual({
      status: 404,
      body: { error: "Slice's history has not been loaded yet." },
    });
  });

  it("does not hide a database that is failing for another reason", async () => {
    const broken = {
      prepare: () => {
        throw new Error("D1 is down");
      },
    } as unknown as D1Database;
    await expect(readHistory(broken, { about: "overview" }, member)).rejects.toThrow("D1 is down");
    await expect(answerHistory(broken, () => ({ about: "overview" }), member)).rejects.toThrow();
  });
});

describe("the loader's report", () => {
  it("counts what it wrote and names a file it did not know, never a person", () => {
    expect(report).toContain("1 roster rows repeat a name within a year and were merged");
    expect(report).toContain("56 roster entries came only from the membership files");
    expect(report).toContain("1 alumni came only from the contact book");
    expect(report).toContain("something-new.csv was not read: this script does not know that file");
    expect(report).toContain("history_seats: 8 rows");
    expect(report.join("\n")).not.toMatch(/Ana|Riley|Crowd/);
  });
});

describe("reading Slice's history", () => {
  it("says what is covered, with semesters in order of time", async () => {
    const told = await ask({ about: "overview" });
    expect(told.loaded).toEqual({
      at: "2026-12-01T12:00:00.000Z",
      source: "made-up files",
      rows: expect.any(Number),
    });
    expect(told.people).toBe(62);
    expect(told.alumni).toBe(3);
    expect(told.years).toEqual([
      { academicYear: "2024–25", people: 2 },
      { academicYear: "2025–26", people: 59 },
    ]);
    expect(told.terms).toEqual([
      { semester: "Fall 2023", offices: 1, projects: 0, seats: 1 },
      { semester: "Spring 2024", offices: 0, projects: 1, seats: 2 },
      { semester: "Fall 2025", offices: 2, projects: 2, seats: 4 },
      { semester: "Fall 2026", offices: 0, projects: 0, seats: 1 },
    ]);
    expect(told.notes).toEqual([{ slug: "organization-history", title: "Slice history" }]);
  });

  it("finds people by part of a name, whatever its accents, and ties a name to its one account", async () => {
    const found = await ask({ about: "people", q: "nunez" });
    expect(found).toEqual({
      page: 1,
      more: false,
      people: [
        {
          id: expect.stringMatching(/^h[0-9a-f]{12}$/),
          name: "José Núñez-Example",
          memberId: null,
          years: ["2024–25"],
          alumni: true,
        },
      ],
    });
    const ana = (await ask({ about: "people", q: " ANA " })) as {
      people: Record<string, unknown>[];
    };
    expect(ana.people).toEqual([
      {
        id: expect.any(String),
        name: "Ana Example",
        memberId: "ana-member",
        years: ["2024–25", "2025–26"],
        alumni: false,
      },
    ]);
    // Two members share this name, so the record is tied to neither.
    const twin = (await ask({ about: "people", q: "sam twin" })) as {
      people: { memberId: unknown }[];
    };
    expect(twin.people[0].memberId).toBeNull();
    // A search is words, never a pattern.
    expect(((await ask({ about: "people", q: "a_a" })) as { people: unknown[] }).people).toEqual(
      [],
    );
  });

  it("lists people a page at a time", async () => {
    const first = (await ask({ about: "people" })) as { more: boolean; people: { name: string }[] };
    expect(first.people).toHaveLength(HISTORY_PAGE);
    expect(first.more).toBe(true);
    const second = (await ask({ about: "people", page: 2 })) as typeof first;
    expect(second.people).toHaveLength(12);
    expect(second.more).toBe(false);
    expect(new Set([...first.people, ...second.people].map((p) => p.name)).size).toBe(62);
    for (const page of [0, 1.5, 1001])
      await expect(ask({ about: "people", page })).rejects.toMatchObject({ status: 400 });
  });

  it("tells everything recorded about one person, with where each record came from", async () => {
    const { people } = (await ask({ about: "people", q: "ana example" })) as {
      people: { id: string }[];
    };
    const told = await ask({ about: "person", id: people[0].id });
    expect(told.person).toEqual({ id: people[0].id, name: "Ana Example", memberId: "ana-member" });
    expect(told.roster).toEqual([
      {
        academicYear: "2024–25",
        name: "Ana Example",
        projectPosition: null,
        semesterJoined: null,
        source: { url: ROSTER_24 },
      },
      {
        academicYear: "2025–26",
        name: "Ana Example",
        projectPosition: "PM",
        semesterJoined: "Fall 2024",
        source: { url: ROSTER_25 },
      },
    ]);
    expect(told.offices).toEqual([
      {
        semester: "Fall 2025",
        body: "Executive Board",
        office: "President",
        personId: people[0].id,
        name: "Ana Example",
        source: { url: ROSTER_25 },
      },
    ]);
    expect(
      (told.teams as { semester: string; client: string }[]).map((t) => [t.semester, t.client]),
    ).toEqual([
      ["Spring 2024", "Example Client"],
      ["Fall 2025", "Example Client"],
      ["Fall 2026", "Example Client"],
    ]);
    expect((told.teams as { people: unknown[] }[])[2].people).toEqual([
      {
        personId: people[0].id,
        name: "Ana Example",
        role: "Project manager",
        roleKind: "pm",
        asOf: "2026-09-29",
        source: { location: "Slide 18", url: DECK },
      },
    ]);
    expect(told.alumni).toBeNull();
    expect(told).not.toHaveProperty("details");
    await expect(ask({ about: "person", id: "h000000000000" })).rejects.toMatchObject({
      status: 404,
    });
  });

  it("tells standing and contact details to a Slice admin only", async () => {
    const { people } = (await ask({ about: "people", q: "ana example" })) as {
      people: { id: string }[];
    };
    const told = (await ask({ about: "person", id: people[0].id }, admin)) as {
      details: Record<string, unknown>[];
    };
    expect(told.details).toHaveLength(2);
    expect(told.details[1]).toMatchObject({
      recorded_in: "2025–26",
      activity_status: "Active",
      school_email: "ana@example.test",
      phone: "555-0100",
      linkedin: "https://linkedin.example/ana",
    });
    // Nothing a member is told carries any of it.
    for (const question of [
      { about: "person", id: people[0].id },
      { about: "people", q: "ana" },
      { about: "term", semester: "Fall 2025" },
      { about: "people", q: "only listed" },
      { about: "alumni" },
    ] as HistoryAsk[])
      expect(JSON.stringify(await ask(question))).not.toMatch(
        /example\.test|555-01|active|Analyst/i,
      );
  });

  it("tells what is recorded about someone who graduated", async () => {
    const { people } = (await ask({ about: "people", q: "riley" })) as { people: { id: string }[] };
    const told = await ask({ about: "person", id: people[0].id });
    expect(told.alumni).toEqual({
      basis: "Listed alumnus/alumna",
      graduation: "2024",
      graduationYear: 2024,
      semesterJoined: "Fall 2021",
      otherName: "Riles",
      source: { label: "Alumni book", url: "https://drive.example/alumni" },
      evidence: { label: "Cords list", url: "https://drive.example/cords" },
    });
    expect(told.offices).toEqual([
      expect.objectContaining({
        semester: "Fall 2023",
        source: { label: "Training", location: "Slide 3; First name on slide", url: DECK },
      }),
    ]);
    const listed = (await ask({ about: "alumni" })) as { alumni: Record<string, unknown>[] };
    expect(listed.alumni.map((a) => [a.name, a.basis, a.graduation, a.graduationYear])).toEqual([
      ["Book Only", "Listed in the alumni contact book", "2023", 2023],
      ["José Núñez-Example", "Likely alumnus/alumna", "Spring 2025", 2025],
      ["Riley Graduate", "Listed alumnus/alumna", "2024", 2024],
    ]);
    const admins = (await ask({ about: "person", id: people[0].id }, admin)) as {
      details: Record<string, unknown>[];
    };
    expect(admins.details[0]).toMatchObject({
      recorded_in: "Alumni records",
      alumni_email: "riley@example.test",
      company: "Example Co",
      job_title: "Analyst",
      industry: "Finance",
      linkedin: "https://linkedin.example/riley",
    });
  });

  it("tells one semester's officers, projects and teams, managers first", async () => {
    const told = await ask({ about: "term", semester: " Fall 2025 " });
    expect(told.semester).toBe("Fall 2025");
    expect((told.offices as { office: string }[]).map((o) => o.office)).toEqual([
      "President",
      "Treasurer",
    ]);
    expect(told.projects).toEqual([
      {
        semester: "Fall 2025",
        client: "Example Client",
        evidence: "Project folder",
        source: { url: "https://drive.example/client" },
      },
      {
        semester: "Fall 2025",
        client: "Other Org",
        evidence: "Project folder",
        source: { url: "https://drive.example/other-org" },
      },
    ]);
    const teams = told.teams as { client: string; people: { name: string; roleKind: string }[] }[];
    expect(teams.map((team) => team.client)).toEqual(["Example Client", "Other Org"]);
    expect(teams[0].people.map((p) => [p.name, p.roleKind])).toEqual([
      ["Ana Example", "pm"],
      ["Sam Twin", "junior-pm"],
      ["Max O'Example", "member"],
    ]);
    expect(teams[1].people[0]).toMatchObject({ role: "PM", roleKind: "pm" });
    for (const semester of ["Summer 2025", "2025", ""])
      await expect(ask({ about: "term", semester })).rejects.toMatchObject({ status: 400 });
  });

  it("follows one client across semesters, however each source wrote its name", async () => {
    const told = (await ask({ about: "client", q: "example client" })) as {
      more: boolean;
      projects: { semester: string; client: string; evidence?: string }[];
      teams: { semester: string; client: string }[];
    };
    expect(told.more).toBe(false);
    expect(told.projects.map((p) => [p.semester, p.client])).toEqual([
      ["Spring 2024", "Example Client — Research"],
      ["Fall 2025", "Example Client"],
    ]);
    expect(told.projects[0]).not.toHaveProperty("evidence");
    expect(told.teams.map((t) => [t.semester, t.client])).toEqual([
      ["Fall 2023", "Example Client"],
      ["Spring 2024", "Example Client"],
      ["Spring 2024", "Research– Example Client"],
      ["Fall 2025", "Example Client"],
      ["Fall 2026", "Example Client"],
    ]);
    for (const q of ["", "e", "%"])
      await expect(ask({ about: "client", q })).rejects.toMatchObject({ status: 400 });
  });

  it("tells the written history to everyone and a roster's own tables to a Slice admin", async () => {
    expect(await ask({ about: "notes" })).toEqual({
      notes: [
        {
          slug: "organization-history",
          title: "Slice history",
          body: "# Slice history\n\nMade-up founding story.",
        },
      ],
    });
    await expect(ask({ about: "tables" })).rejects.toMatchObject({ status: 403 });
    expect(await ask({ about: "tables" }, admin)).toEqual({
      tables: [
        {
          name: "roster-leadership-tables",
          recordedIn: "2025–26",
          sourceRow: "4",
          cells: ["President", "Ana Example"],
        },
      ],
    });
  });
});

describe("what a reader is told about people beyond their place in Slice", () => {
  const idOf = async (q: string) =>
    ((await ask({ about: "people", q })) as { people: { id: string }[] }).people[0].id;

  it("tells a reader at 'offered' studies, work and what people gave to be reached by", async () => {
    const riley = (await ask({ about: "person", id: await idOf("riley") }, offered)) as {
      details: Record<string, unknown>[];
    };
    expect(riley.details).toEqual([
      expect.objectContaining({
        recorded_in: "Alumni records",
        alumni_email: "riley@example.test",
        linkedin: "https://linkedin.example/riley",
        company: "Example Co",
        job_title: "Analyst",
        industry: "Finance",
        source_url: "https://drive.example/alumni",
      }),
    ]);
    // Standing, a phone number and a school address are not among them, by column or by value.
    const ana = (await ask({ about: "person", id: await idOf("ana example") }, offered)) as {
      details: Record<string, unknown>[];
    };
    expect(ana.details).toEqual([
      expect.objectContaining({ recorded_in: "2024–25", grade: "Junior" }),
      expect.objectContaining({ recorded_in: "2025–26", linkedin: "https://linkedin.example/ana" }),
    ]);
    for (const row of ana.details)
      for (const column of ["activity_status", "phone", "school_email", "birthday"])
        expect(row).not.toHaveProperty(column);
    expect(JSON.stringify(ana)).not.toMatch(/555-01|ana@example\.test|Active/);
    // A roster entry that says only what is private has nothing to tell at this level.
    const jose = (await ask({ about: "person", id: await idOf("nunez") }, offered)) as {
      details: unknown[];
    };
    expect(jose.details).toEqual([]);
    expect(
      ((await ask({ about: "person", id: await idOf("nunez") }, admin)) as { details: unknown[] })
        .details,
    ).toHaveLength(1);
  });

  it("lists everyone's details a page at a time, for one source or all, to a reader who is told them", async () => {
    await expect(ask({ about: "details" })).rejects.toMatchObject({ status: 403 });
    const book = (await ask({ about: "details", recordedIn: " Alumni records " }, offered)) as {
      page: number;
      more: boolean;
      details: Record<string, unknown>[];
    };
    expect([book.page, book.more]).toEqual([1, false]);
    expect(book.details.map((row) => row.company).sort()).toEqual(["Example Co", "Other Co"]);
    expect(book.details[0]).not.toHaveProperty("phone");
    const everything = (await ask({ about: "details" }, admin)) as typeof book;
    expect(everything.more).toBe(true);
    expect(everything.details).toHaveLength(HISTORY_PAGE);
    expect(everything.details[0]).toHaveProperty("phone");
    const last = (await ask({ about: "details", page: 2 }, admin)) as typeof book;
    expect(last.more).toBe(false);
    // At "offered" the many roster entries that say only a person's standing are left out.
    const some = (await ask({ about: "details", recordedIn: "2025–26" }, offered)) as typeof book;
    expect(some.details.map((row) => row.linkedin)).toEqual(["https://linkedin.example/ana"]);
    await expect(ask({ about: "tables" }, offered)).rejects.toMatchObject({ status: 403 });
  });

  it("gives the address of a person's picture when the reader may be shown it", async () => {
    const pictured = {
      members: [{ id: "ana-member", name: "Ana Example", picture: "/pictures/ana-member" }],
      details: "none" as const,
    };
    const listed = (await ask({ about: "people", q: "ana example" }, pictured)) as {
      people: Record<string, unknown>[];
    };
    expect(listed.people[0]).toMatchObject({
      memberId: "ana-member",
      picture: "/pictures/ana-member",
    });
    const one = await ask({ about: "person", id: await idOf("ana example") }, pictured);
    expect(one.person).toMatchObject({ picture: "/pictures/ana-member" });
    expect(
      (await ask({ about: "person", id: await idOf("ana example") })).person,
    ).not.toHaveProperty("picture");
  });
});

describe("asking", () => {
  it("reads a question from an address", () => {
    const at = (path: string, query = "") => askedAt(path, new URLSearchParams(query));
    expect(at("")).toEqual({ about: "overview" });
    expect(at("/")).toEqual({ about: "overview" });
    expect(at("/people", "q=ana&page=2")).toEqual({ about: "people", q: "ana", page: 2 });
    expect(at("/people")).toEqual({ about: "people", q: "", page: undefined });
    expect(at("/people/h123")).toEqual({ about: "person", id: "h123" });
    expect(at("/terms/Fall%202025")).toEqual({ about: "term", semester: "Fall 2025" });
    expect(at("/terms/%E0%A4%A")).toEqual({ about: "term", semester: "%E0%A4%A" });
    expect(at("/clients", "q=example")).toEqual({ about: "client", q: "example" });
    expect(at("/clients")).toEqual({ about: "client", q: "" });
    expect(at("/alumni", "page=3")).toEqual({ about: "alumni", page: 3 });
    expect(at("/details", "in=Alumni%20records&page=2")).toEqual({
      about: "details",
      recordedIn: "Alumni records",
      page: 2,
    });
    expect(at("/details")).toEqual({ about: "details", recordedIn: "", page: undefined });
    expect(at("/notes")).toEqual({ about: "notes" });
    expect(at("/tables")).toEqual({ about: "tables" });
    for (const path of ["/terms", "/people/a/b", "/notes/x", "/other", "/alumni/x"])
      expect(() => at(path)).toThrow(HistoryError);
  });

  it("reads a question from an AI's call, saying what is missing", () => {
    expect(askedBy({ about: "overview" })).toEqual({ about: "overview" });
    expect(askedBy({ about: "people", q: "ana", page: 2 })).toEqual({
      about: "people",
      q: "ana",
      page: 2,
    });
    expect(askedBy({ about: "person", id: "h1" })).toEqual({ about: "person", id: "h1" });
    expect(askedBy({ about: "term", semester: "Fall 2025" })).toEqual({
      about: "term",
      semester: "Fall 2025",
    });
    expect(askedBy({ about: "client", q: "example" })).toEqual({ about: "client", q: "example" });
    expect(askedBy({ about: "alumni", page: 2 })).toEqual({ about: "alumni", page: 2 });
    expect(askedBy({ about: "tables" })).toEqual({ about: "tables" });
    expect(askedBy({ about: "details", recordedIn: "2026–27", page: 2 })).toEqual({
      about: "details",
      recordedIn: "2026–27",
      page: 2,
    });
    expect(() => askedBy({ about: "person" })).toThrow('"person" needs "id".');
    expect(() => askedBy({ about: "term", semester: " " })).toThrow('"term" needs "semester".');
    expect(() => askedBy({ about: "client" })).toThrow('"client" needs "q".');
  });

  it("turns a refusal into its status and words, including one made while working out the question", async () => {
    expect(
      await answerHistory(fixture.db, () => askedAt("/nowhere", new URLSearchParams()), member),
    ).toEqual({
      status: 404,
      body: { error: "Slice's history has nothing at that address." },
    });
    const told = await answerHistory(fixture.db, () => ({ about: "notes" }), member);
    expect(told.status).toBe(200);
  });

  it("ties records to active and invited members only, and sorts semesters", () => {
    expect(
      currentMembers([
        { id: "a", name: "Ana", status: "active" },
        { id: "b", name: "Max", status: "suspended" },
        { id: "c", name: "Sam", status: "invited" },
        // Waiting for approval, under a name they typed themselves.
        { id: "d", name: "Ana", status: "pending" },
      ]),
    ).toEqual([
      { id: "a", name: "Ana" },
      { id: "c", name: "Sam" },
    ]);
    // A picture's address comes from the caller, who knows where this reader may load it from.
    expect(
      currentMembers(
        [
          { id: "a", name: "Ana", status: "active", photo: "key-a" },
          { id: "c", name: "Sam", status: "invited", photo: null },
        ],
        (person) => (person.photo ? `/pictures/${person.id}` : null),
      ),
    ).toEqual([
      { id: "a", name: "Ana", picture: "/pictures/a" },
      { id: "c", name: "Sam" },
    ]);
    expect(nameKey("  José  Núñez-Example, Jr. ")).toBe("jose nunez example jr");
    expect(nameKey("Max O'Example")).toBe("max o example");
    expect(termOf("Spring 2026")).toBe(4052);
    expect(termOf("Fall 2025")).toBe(4051);
    expect(termOf("Summer 2025")).toBeNull();
  });
});
