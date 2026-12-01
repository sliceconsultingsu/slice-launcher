// Turns Slice's history files into the SQL that fills the history tables
// (platform/migrations/0015_history.sql, docs/history.md).
//
//   node scripts/history-load.mjs <folder> --source "<where the files came from>" --out <file.sql>
//
// The folder holds the reference files of the history skill, by their own names. The files and
// the SQL hold real people's records: keep both outside this repository, and delete the SQL once
// it has been run. What this prints is counts only.
//
// A load replaces everything in the tables. Names and titles are written as the files have
// them; the same name spelled two ways stays two people.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import process from "node:process";
import console from "node:console";

/** Rows of a CSV file: quoted cells may hold commas, quotes written twice, and line breaks. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) rows.push([...row, cell]);
  return rows.filter((cells) => cells.some((value) => value.trim() !== ""));
}

/** A CSV file as one object per row, by column name. Names and values are trimmed. */
export function records(text) {
  const [header = [], ...rows] = parseCsv(text.replace(/^\uFEFF/, ""));
  const names = header.map((name) => name.trim());
  return rows.map((cells) =>
    Object.fromEntries(names.map((name, index) => [name, (cells[index] ?? "").trim()])),
  );
}

/** The same rule as nameKey in platform/src/history/history.ts. */
export const nameKey = (name) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** The same rule as termOf in platform/src/history/history.ts. */
export function termOf(semester) {
  const found = /^(Spring|Fall) (\d{4})$/.exec(semester.trim());
  return found ? Number(found[2]) * 2 + (found[1] === "Fall" ? 1 : 0) : null;
}

const personId = (key) => `h${createHash("sha256").update(key).digest("hex").slice(0, 12)}`;
const filled = (value) => (value && value.trim() ? value.trim() : null);
const firstLink = (value) => filled((value ?? "").split("|")[0]);
/**
 * A roster's project position, as members are told it. Where the column says someone was
 * inactive, that is their standing, which is kept with the details and told to admins only.
 */
const position = (value) => (/inactive/i.test(value ?? "") ? null : value);

function roleKind(role) {
  if (/junior/i.test(role)) return "junior-pm";
  if (/project manager|^pm$/i.test(role.trim())) return "pm";
  return "member";
}

/** "complete-roster-2025-2026.csv" to { year: "2025–26", start: 2025 }. */
function rosterYear(file) {
  const found = /^complete-roster-(\d{4})-(\d{4})\.csv$/.exec(file);
  return found ? { year: `${found[1]}–${found[2].slice(2)}`, start: Number(found[1]) } : null;
}
const yearStart = (year) => Number(/^(\d{4})/.exec(year)?.[1]);

/**
 * Builds every table's rows from the files, given as { "file name": "contents" }. Returns the
 * rows by table and a report of counts. Throws when a file cannot be understood, so a half-read
 * history is never loaded.
 */
export function build(files) {
  const report = [];
  const people = new Map();
  /** The person a name belongs to, added if new. A roster's spelling replaces an earlier one. */
  const person = (name, { prefer = false } = {}) => {
    const key = nameKey(name);
    if (!key) return null;
    const known = people.get(key);
    if (!known) people.set(key, { id: personId(key), name: name.trim(), name_key: key });
    else if (prefer) known.name = name.trim();
    return people.get(key).id;
  };
  const read = (file) => (file in files ? records(files[file]) : null);
  const term = (semester, file) => {
    const found = termOf(semester);
    if (found === null) throw new Error(`${file}: "${semester}" is not a semester.`);
    return found;
  };
  const tables = {
    history_people: [],
    history_roster: [],
    history_details: [],
    history_offices: [],
    history_projects: [],
    history_seats: [],
    history_alumni: [],
    history_notes: [],
    history_tables: [],
  };

  // Rosters. A year's link is in the membership files, not in the roster's own.
  const rosterLinks = new Map();
  const membership = [
    ...(read("membership-2024-2026.csv") ?? []),
    ...(read("membership-2026-2027.csv") ?? []),
  ];
  for (const row of membership)
    if (row["Master roster"]) rosterLinks.set(row["Academic year"], row["Master roster"]);
  const starts = read("membership-starts.csv") ?? [];
  for (const row of starts)
    if (row.Source && !rosterLinks.has(row["Roster year"]))
      rosterLinks.set(row["Roster year"], row.Source);

  const roster = new Map();
  const details = new Map();
  const rosterRow = (name, year, file, { prefer = false } = {}) => {
    const id = person(name, { prefer });
    if (!id) return null;
    const link = rosterLinks.get(year);
    if (!link) throw new Error(`${file}: no link is recorded for the ${year} roster.`);
    const key = `${id}\n${year}`;
    if (!roster.has(key))
      roster.set(key, {
        person_id: id,
        academic_year: year,
        year_start: yearStart(year),
        name_as_recorded: name.trim(),
        project_position: null,
        semester_joined: null,
        source_url: link,
      });
    return roster.get(key);
  };
  const detailRow = (id, recordedIn, link) => {
    const key = `${id}\n${recordedIn}`;
    if (!details.has(key))
      details.set(key, {
        person_id: id,
        recorded_in: recordedIn,
        activity_status: null,
        grade: null,
        home_college: null,
        majors: null,
        minors: null,
        expected_graduation: null,
        birthday: null,
        school_email: null,
        school_gmail: null,
        personal_email: null,
        alumni_email: null,
        phone: null,
        linkedin: null,
        instagram: null,
        company: null,
        job_title: null,
        industry: null,
        updated: null,
        source_url: link,
      });
    return details.get(key);
  };
  /** Sets what is not yet known; a value already recorded for the row is kept. */
  const fill = (row, values) => {
    for (const [name, value] of Object.entries(values)) row[name] ??= filled(value);
  };

  let repeated = 0;
  for (const file of Object.keys(files).sort()) {
    const year = rosterYear(file);
    if (!year) continue;
    for (const row of records(files[file])) {
      const name = row["Contact Information — Name"] || row["Individual Information — Name"];
      if (!filled(name)) continue;
      const before = roster.size;
      const entry = rosterRow(name, year.year, file, { prefer: true });
      if (roster.size === before) repeated++;
      const listed = row["Project Position"] ?? row.Position;
      fill(entry, {
        project_position: position(listed),
        semester_joined: row["Semester Joined"],
      });
      fill(detailRow(entry.person_id, year.year, entry.source_url), {
        activity_status: row["Activity Status"] || (position(listed) === null ? listed : ""),
        grade: row.Grade,
        home_college: row["Home College"],
        majors: row["Major(s)"],
        minors: row["Minor(s)"],
        expected_graduation: row["Expected Grad"],
        birthday: row.Birthday,
        school_email: row["SYR Email"],
        school_gmail: row["SYR Gmail"],
        personal_email: row["Personal Email"],
        phone: row["Phone #"],
        linkedin: row["LinkedIn link target"] || row.LinkedIn,
        instagram: row["Instagram (optional) link target"] || row["Instagram (optional)"],
      });
    }
  }
  if (repeated) report.push(`${repeated} roster rows repeat a name within a year and were merged`);
  // The shorter membership files say the same things; whatever only they have is kept too.
  let onlyInMembership = 0;
  for (const row of membership) {
    if (!filled(row["Name as recorded"])) continue;
    const before = roster.size;
    const entry = rosterRow(row["Name as recorded"], row["Academic year"], "membership");
    if (roster.size > before) onlyInMembership++;
    fill(entry, { project_position: position(row["Project position"]) });
    if (filled(row["Documented activity status"]))
      fill(detailRow(entry.person_id, entry.academic_year, entry.source_url), {
        activity_status: row["Documented activity status"],
      });
  }
  for (const row of starts) {
    if (!filled(row.Name)) continue;
    const before = roster.size;
    const entry = rosterRow(row.Name, row["Roster year"], "membership-starts.csv");
    if (roster.size > before) onlyInMembership++;
    fill(entry, { semester_joined: row["Semester joined as recorded"] });
  }
  if (onlyInMembership)
    report.push(`${onlyInMembership} roster entries came only from the membership files`);

  // Alumni, and what the contact book says about them.
  const alumni = new Map();
  for (const row of read("alumni.csv") ?? []) {
    const id = person(row.Name);
    if (!id) continue;
    const graduation = filled(row["Listed graduation year or expected graduation term"]);
    const link = firstLink(row["Source link"]);
    if (!link) throw new Error("alumni.csv: a row has no source link.");
    alumni.set(id, {
      person_id: id,
      basis: row["Basis for inclusion"] || "Listed",
      graduation,
      graduation_year: Number(/\d{4}/.exec(graduation ?? "")?.[0]) || null,
      semester_joined: filled(row["Semester Joined"]),
      other_name: filled(row["Other name in source"]),
      source_label: filled(row.Source),
      source_url: link,
      evidence: filled(row["Additional evidence"]),
      evidence_url: firstLink(row["Additional source link"]),
    });
    fill(detailRow(id, "Alumni records", link), {
      home_college: row["Home College"],
      majors: row["Major(s)"],
      minors: row["Minor(s)"],
      birthday: row.Birthday,
      school_email: row["SYR Email"],
      school_gmail: row["SYR Gmail"],
      personal_email: row["Personal Email"],
      alumni_email: row["Alumni contact email"],
      phone: row["Phone #"],
      linkedin: row.LinkedIn,
      instagram: row["Instagram (optional)"],
      company: row.Company,
      job_title: row.Role,
      industry: row.Industry,
      updated: row["Contact book date updated"],
    });
  }
  let onlyInBook = 0;
  for (const row of read("complete-alumni-contact-book.csv") ?? []) {
    const id = person(row.Name);
    if (!id) continue;
    const known = alumni.get(id);
    if (!known) onlyInBook++;
    const link = known?.source_url ?? [...alumni.values()][0]?.source_url;
    if (!link) throw new Error("complete-alumni-contact-book.csv needs alumni.csv for its link.");
    if (!known)
      alumni.set(id, {
        person_id: id,
        basis: "Listed in the alumni contact book",
        graduation: filled(row["Grad Year"]),
        graduation_year: Number(/\d{4}/.exec(row["Grad Year"] ?? "")?.[0]) || null,
        semester_joined: null,
        other_name: null,
        source_label: "Slice Consulting Alumni Contact Book",
        source_url: link,
        evidence: null,
        evidence_url: null,
      });
    fill(detailRow(id, "Alumni records", link), {
      alumni_email: row.Email,
      linkedin: row.LinkedIn,
      company: row.Company,
      job_title: row.Role,
      industry: row.Industry,
      updated: row["Date updated"],
    });
  }
  if (onlyInBook) report.push(`${onlyInBook} alumni came only from the contact book`);

  // Offices.
  const offices = (file, columns) => {
    for (const row of read(file) ?? []) {
      const name = row[columns.name];
      const id = person(name);
      if (!id) continue;
      tables.history_offices.push({
        semester: row.Semester,
        term: term(row.Semester, file),
        body: row.Body,
        office: row.Office,
        person_id: id,
        name_as_recorded: name,
        source_label: filled(row[columns.label]),
        source_location: filled(
          [row[columns.location], row["Identity detail"]].filter(filled).join("; "),
        ),
        source_url: row[columns.url],
      });
    }
  };
  offices("early-leadership.csv", {
    name: "Name as listed",
    label: "Drive source",
    location: "Slide",
    url: "Source link",
  });
  offices("leadership-by-semester.csv", { name: "Name as recorded", url: "Leadership source" });

  // Clients and projects.
  for (const row of read("projects-by-semester.csv") ?? []) {
    const client = row["Client or project as recorded"];
    if (!filled(client)) continue;
    tables.history_projects.push({
      semester: row.Semester,
      term: term(row.Semester, "projects-by-semester.csv"),
      client,
      client_key: nameKey(client),
      evidence: filled(row.Evidence),
      source_url: row["Drive folder"],
    });
  }

  // Team seats.
  const seats = (file, columns) => {
    for (const row of read(file) ?? []) {
      const name = row[columns.name];
      const id = person(name);
      const client = row[columns.client];
      if (!id || !filled(client)) continue;
      // A list that gives its date and no semester belongs to the semester of that date.
      const date = columns.asOf ? row[columns.asOf] : "";
      const semester =
        row.Semester ||
        (/^\d{4}-\d{2}/.test(date)
          ? `${Number(date.slice(5, 7)) >= 7 ? "Fall" : "Spring"} ${date.slice(0, 4)}`
          : "");
      tables.history_seats.push({
        semester,
        term: term(semester, file),
        client,
        client_key: nameKey(client),
        person_id: id,
        name_as_recorded: name,
        role: row[columns.role],
        role_kind: roleKind(row[columns.role]),
        as_of: filled(date),
        source_label: filled(row[columns.label]),
        source_location: filled(row[columns.location]),
        source_url: row[columns.url],
      });
    }
  };
  seats("early-project-teams.csv", {
    client: "Client or project as listed",
    name: "Name as listed",
    role: "Role",
    label: "Drive source",
    location: "Slide",
    url: "Source link",
  });
  seats("spring-2024-project-managers.csv", {
    client: "Project as listed",
    name: "Name as listed",
    role: "Role",
    label: "Drive source",
    url: "Source link",
  });
  seats("spring-2024-charters-and-team-credits.csv", {
    client: "Client or project",
    name: "Name as listed",
    role: "Source role",
    label: "Drive source",
    url: "Source link",
  });
  seats("team-assignments.csv", {
    client: "Client",
    name: "Name as recorded",
    role: "Team role",
    url: "Drive source",
  });
  seats("fall-2026-team-assignments.csv", {
    client: "Project",
    name: "Name",
    role: "Assigned role",
    asOf: "As of",
    location: "Location",
    url: "Source",
  });

  // Written history, and tables copied from a roster as they stand.
  for (const [file, text] of Object.entries(files)) {
    if (file.endsWith(".md") && file !== "SKILL.md")
      tables.history_notes.push({
        slug: file.slice(0, -3),
        title: /^#\s+(.+)$/m.exec(text)?.[1].trim() ?? file.slice(0, -3),
        body: text.trim(),
      });
    if (/^roster-.*-tables\.csv$/.test(file))
      for (const row of records(text)) {
        const { "Roster year": year, "Source row": sourceRow, ...cells } = row;
        const values = Object.values(cells);
        while (values.length && values.at(-1) === "") values.pop();
        tables.history_tables.push({
          name: file.slice(0, -4),
          recorded_in: year,
          source_row: sourceRow,
          cells: JSON.stringify(values),
        });
      }
  }

  tables.history_people = [...people.values()].sort((a, b) => a.name_key.localeCompare(b.name_key));
  tables.history_roster = [...roster.values()];
  tables.history_details = [...details.values()];
  tables.history_alumni = [...alumni.values()];
  const known = new Set([
    "SKILL.md",
    "alumni.csv",
    "complete-alumni-contact-book.csv",
    "early-leadership.csv",
    "early-project-teams.csv",
    "fall-2026-team-assignments.csv",
    "leadership-by-semester.csv",
    "membership-2024-2026.csv",
    "membership-2026-2027.csv",
    "membership-starts.csv",
    "projects-by-semester.csv",
    "spring-2024-charters-and-team-credits.csv",
    "spring-2024-project-managers.csv",
    "team-assignments.csv",
  ]);
  for (const file of Object.keys(files))
    if (
      !known.has(file) &&
      !rosterYear(file) &&
      !file.endsWith(".md") &&
      !/^roster-.*-tables\.csv$/.test(file)
    )
      report.push(`${file} was not read: this script does not know that file`);
  for (const [name, rows] of Object.entries(tables)) report.push(`${name}: ${rows.length} rows`);
  return { tables, report };
}

const literal = (value) =>
  value === null || value === undefined
    ? "NULL"
    : typeof value === "number"
      ? String(value)
      : `'${String(value).replaceAll("'", "''")}'`;

/** The statements that empty the tables and fill them again, children first. */
export function toSql(tables, { source, now = new Date() }) {
  const order = [
    "history_tables",
    "history_notes",
    "history_alumni",
    "history_seats",
    "history_projects",
    "history_offices",
    "history_details",
    "history_roster",
    "history_people",
  ];
  const lines = order.map((name) => `DELETE FROM ${name};`);
  let count = 0;
  for (const name of [...order].reverse()) {
    const rows = tables[name];
    if (!rows.length) continue;
    const columns = Object.keys(rows[0]);
    for (let start = 0; start < rows.length; start += 25) {
      const values = rows
        .slice(start, start + 25)
        .map((row) => `(${columns.map((column) => literal(row[column])).join(", ")})`);
      lines.push(`INSERT INTO ${name} (${columns.join(", ")}) VALUES\n${values.join(",\n")};`);
    }
    count += rows.length;
  }
  lines.push(
    `INSERT INTO history_loads (loaded_at, source, row_count) VALUES (${literal(now.toISOString())}, ${literal(source)}, ${count});`,
  );
  return `${lines.join("\n")}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    const [folder, ...rest] = process.argv.slice(2);
    const option = (name) => {
      const at = rest.indexOf(name);
      return at >= 0 ? rest[at + 1] : undefined;
    };
    const source = option("--source");
    const out = option("--out");
    if (!folder || !source || !out)
      throw new Error(
        'Usage: node scripts/history-load.mjs <folder> --source "<where the files came from>" --out <file.sql>',
      );
    const files = Object.fromEntries(
      readdirSync(folder)
        .filter((name) => name.endsWith(".csv") || name.endsWith(".md"))
        .map((name) => [name, readFileSync(join(folder, name), "utf8")]),
    );
    const { tables, report } = build(files);
    writeFileSync(out, toSql(tables, { source }), { mode: 0o600 });
    for (const line of report) console.log(line);
    console.log(`Wrote ${out}. It holds real people's records: run it, then delete it.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
