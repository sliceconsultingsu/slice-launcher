// Slice's history, read from the tables in migrations/0015_history.sql (docs/history.md): who
// was a member in which year, who held which office, which clients Slice worked for and who was
// on each team, and who has graduated. Everything here only reads. The tables are filled by an
// operator with scripts/history-load.mjs, and until they exist or are filled there is simply no
// history to tell.

type Database = Pick<D1Database, "prepare">;

/** A refusal that is safe to show to the person or the AI that asked. */
export class HistoryError extends Error {
  constructor(
    readonly status: 400 | 403 | 404,
    message: string,
  ) {
    super(message);
  }
}

/** How many people or projects one answer lists. */
export const HISTORY_PAGE = 50;

/**
 * A name as the records are matched on it: lower case, without accents or punctuation, with
 * single spaces. scripts/history-load.mjs writes name_key by the same rule.
 */
export const nameKey = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Where a semester falls in time: twice its year, plus one for fall. Null when the words are
 * not a spring or fall semester, such as "Fall 2025".
 */
export function termOf(semester: string): number | null {
  const found = /^(Spring|Fall) (\d{4})$/.exec(semester.trim());
  if (!found) return null;
  return Number(found[2]) * 2 + (found[1] === "Fall" ? 1 : 0);
}

/** What can be asked. */
export type HistoryAsk =
  | { about: "overview" }
  | { about: "people"; q?: string; page?: number }
  | { about: "person"; id: string }
  | { about: "term"; semester: string }
  | { about: "client"; q: string }
  | { about: "alumni"; page?: number }
  | { about: "notes" }
  | { about: "details"; recordedIn?: string; page?: number }
  | { about: "tables" };

/**
 * How much a reader is told of what the records say about a person beyond their place in Slice.
 * "offered" is what people gave so that members could reach them, and their studies and work.
 * "all" adds their standing and the ways to reach them that they gave Slice for its own use.
 */
export type HistoryDetails = "none" | "offered" | "all";
/** The columns of history_details told at "offered". */
export const OFFERED_DETAILS = [
  "alumni_email",
  "linkedin",
  "grade",
  "home_college",
  "majors",
  "minors",
  "expected_graduation",
  "company",
  "job_title",
  "industry",
  "updated",
] as const;
/** The columns told only at "all". */
export const PRIVATE_DETAILS = [
  "activity_status",
  "birthday",
  "school_email",
  "school_gmail",
  "personal_email",
  "phone",
  "instagram",
] as const;

/** Who is asking, as far as the answer depends on it. */
export interface HistoryReader {
  /**
   * Slice's current members, so a person in the records can be tied to their account, each with
   * the address of their picture where this reader may be shown it.
   */
  members: readonly { id: string; name: string; picture?: string }[];
  /** How much of people's standing, studies and contact details this reader is told. */
  details: HistoryDetails;
}

const missingTable = (error: unknown) =>
  error instanceof Error && /no such table: history_/.test(error.message);

async function rows<Row>(db: Database, sql: string, ...values: unknown[]): Promise<Row[]> {
  return (
    await db
      .prepare(sql)
      .bind(...values)
      .all<Row>()
  ).results;
}

/** Where a record came from, leaving out what the record does not say. */
function source(row: {
  source_label?: string | null;
  source_location?: string | null;
  source_url: string;
}) {
  return {
    ...(row.source_label ? { label: row.source_label } : {}),
    ...(row.source_location ? { location: row.source_location } : {}),
    url: row.source_url,
  };
}

/**
 * The account of each name that exactly one current member has. A name two members share is
 * tied to neither, and "Member" is what an account is called before its person names it.
 */
function accounts(members: HistoryReader["members"]) {
  const found = new Map<string, HistoryReader["members"][number] | null>();
  for (const member of members) {
    const key = nameKey(member.name);
    if (!key || key === "member") continue;
    found.set(key, found.has(key) ? null : member);
  }
  return (key: string) => {
    const member = found.get(key);
    return {
      memberId: member?.id ?? null,
      ...(member?.picture ? { picture: member.picture } : {}),
    };
  };
}

/** The columns of history_details a reader at this level is told, and which rows have any. */
function detailColumns(level: Exclude<HistoryDetails, "none">) {
  const told = level === "all" ? [...OFFERED_DETAILS, ...PRIVATE_DETAILS] : [...OFFERED_DETAILS];
  return {
    select: `person_id, recorded_in, ${told.join(", ")}, source_url`,
    some: `(${told.map((column) => `${column} IS NOT NULL`).join(" OR ")})`,
  };
}

interface LoadRow {
  loaded_at: string;
  source: string;
  row_count: number;
}
/** The newest load, or null when the tables are missing or have never been filled. */
async function newestLoad(db: Database) {
  try {
    const [load] = await rows<LoadRow>(
      db,
      "SELECT loaded_at, source, row_count FROM history_loads ORDER BY id DESC LIMIT 1",
    );
    return load ? { at: load.loaded_at, source: load.source, rows: load.row_count } : null;
  } catch (error) {
    if (missingTable(error)) return null;
    throw error;
  }
}

const page = (asked: number | undefined) => {
  const number = asked ?? 1;
  if (!Number.isInteger(number) || number < 1 || number > 1000)
    throw new HistoryError(400, "Ask for a page from 1 to 1000.");
  return number;
};
/** One page of a list that was read one row past its end. */
function paged<Row>(found: Row[], number: number) {
  return { page: number, more: found.length > HISTORY_PAGE, list: found.slice(0, HISTORY_PAGE) };
}
/** A search as a LIKE pattern over a key column, with nothing in it treated as a wildcard. */
const like = (words: string) => `%${nameKey(words).replace(/[\\%_]/g, "\\$&")}%`;

interface PersonRow {
  id: string;
  name: string;
  name_key: string;
}
interface SeatRow {
  semester: string;
  term: number;
  client: string;
  person_id: string;
  name_as_recorded: string;
  role: string;
  role_kind: string;
  as_of: string | null;
  source_label: string | null;
  source_location: string | null;
  source_url: string;
}
interface OfficeRow {
  semester: string;
  body: string;
  office: string;
  person_id: string;
  name_as_recorded: string;
  source_label: string | null;
  source_location: string | null;
  source_url: string;
}
interface ProjectRow {
  semester: string;
  client: string;
  evidence: string | null;
  source_url: string;
}

const SEAT_ORDER =
  "CASE role_kind WHEN 'pm' THEN 0 WHEN 'junior-pm' THEN 1 ELSE 2 END, name_as_recorded";
const seatColumns =
  "semester, term, client, person_id, name_as_recorded, role, role_kind, as_of, source_label, source_location, source_url";
const officeColumns =
  "semester, body, office, person_id, name_as_recorded, source_label, source_location, source_url";

const project = (row: ProjectRow) => ({
  semester: row.semester,
  client: row.client,
  ...(row.evidence ? { evidence: row.evidence } : {}),
  source: source(row),
});
const office = (row: OfficeRow) => ({
  semester: row.semester,
  body: row.body,
  office: row.office,
  personId: row.person_id,
  name: row.name_as_recorded,
  source: source(row),
});
/** Seats as teams: one per semester and client, in the order the seats were read. */
function teams(seats: SeatRow[]) {
  const found = new Map<
    string,
    { semester: string; client: string; people: Record<string, unknown>[] }
  >();
  for (const seat of seats) {
    const key = `${seat.term}\n${seat.client}`;
    const team = found.get(key) ?? { semester: seat.semester, client: seat.client, people: [] };
    team.people.push({
      personId: seat.person_id,
      name: seat.name_as_recorded,
      role: seat.role,
      roleKind: seat.role_kind,
      ...(seat.as_of ? { asOf: seat.as_of } : {}),
      source: source(seat),
    });
    found.set(key, team);
  }
  return [...found.values()];
}

/**
 * Answers one question about Slice's history. Names and titles are as the records wrote them,
 * and every record says where it came from. Throws HistoryError for a question that cannot be
 * answered, in words that can be shown.
 */
export async function readHistory(
  db: Database,
  ask: HistoryAsk,
  reader: HistoryReader,
): Promise<Record<string, unknown>> {
  const loaded = await newestLoad(db);
  if (ask.about === "overview" && !loaded)
    return { loaded: null, people: 0, alumni: 0, years: [], terms: [], notes: [] };
  if (!loaded) throw new HistoryError(404, "Slice's history has not been loaded yet.");
  const account = accounts(reader.members);

  switch (ask.about) {
    case "overview": {
      const [counts] = await rows<{ people: number; alumni: number }>(
        db,
        "SELECT (SELECT count(*) FROM history_people) AS people, (SELECT count(*) FROM history_alumni) AS alumni",
      );
      const years = await rows<{ academic_year: string; people: number }>(
        db,
        "SELECT academic_year, count(*) AS people FROM history_roster GROUP BY academic_year ORDER BY min(year_start)",
      );
      const counted = await rows<{ kind: string; semester: string; term: number; n: number }>(
        db,
        `SELECT 'offices' AS kind, semester, term, count(*) AS n FROM history_offices GROUP BY term, semester
         UNION ALL SELECT 'projects', semester, term, count(*) FROM history_projects GROUP BY term, semester
         UNION ALL SELECT 'seats', semester, term, count(*) FROM history_seats GROUP BY term, semester`,
      );
      const terms = new Map<number, Record<string, string | number>>();
      for (const row of counted)
        terms.set(row.term, {
          offices: 0,
          projects: 0,
          seats: 0,
          ...terms.get(row.term),
          semester: row.semester,
          [row.kind]: row.n,
        });
      return {
        loaded,
        people: counts!.people,
        alumni: counts!.alumni,
        years: years.map((row) => ({ academicYear: row.academic_year, people: row.people })),
        terms: [...terms.entries()].sort(([a], [b]) => a - b).map(([, term]) => term),
        notes: await rows<{ slug: string; title: string }>(
          db,
          "SELECT slug, title FROM history_notes ORDER BY slug",
        ),
      };
    }

    case "people": {
      const number = page(ask.page);
      const words = (ask.q ?? "").trim();
      const found = await rows<PersonRow & { years: string | null; alumni: number }>(
        db,
        `SELECT p.id, p.name, p.name_key,
           (SELECT group_concat(academic_year, '|') FROM (SELECT academic_year FROM history_roster r WHERE r.person_id = p.id ORDER BY year_start)) AS years,
           EXISTS (SELECT 1 FROM history_alumni a WHERE a.person_id = p.id) AS alumni
         FROM history_people p
         WHERE ? = '' OR p.name_key LIKE ? ESCAPE '\\'
         ORDER BY p.name_key LIMIT ? OFFSET ?`,
        nameKey(words),
        like(words),
        HISTORY_PAGE + 1,
        (number - 1) * HISTORY_PAGE,
      );
      const { list, ...rest } = paged(found, number);
      return {
        ...rest,
        people: list.map((row) => ({
          id: row.id,
          name: row.name,
          ...account(row.name_key),
          years: row.years ? row.years.split("|") : [],
          alumni: row.alumni === 1,
        })),
      };
    }

    case "person": {
      const [person] = await rows<PersonRow>(
        db,
        "SELECT id, name, name_key FROM history_people WHERE id = ?",
        ask.id,
      );
      if (!person) throw new HistoryError(404, "Nobody in Slice's history has that ID.");
      const roster = await rows<{
        academic_year: string;
        name_as_recorded: string;
        project_position: string | null;
        semester_joined: string | null;
        source_url: string;
      }>(
        db,
        "SELECT academic_year, name_as_recorded, project_position, semester_joined, source_url FROM history_roster WHERE person_id = ? ORDER BY year_start",
        person.id,
      );
      const [graduated] = await rows<{
        basis: string;
        graduation: string | null;
        graduation_year: number | null;
        semester_joined: string | null;
        other_name: string | null;
        source_label: string | null;
        source_url: string;
        evidence: string | null;
        evidence_url: string | null;
      }>(
        db,
        "SELECT basis, graduation, graduation_year, semester_joined, other_name, source_label, source_url, evidence, evidence_url FROM history_alumni WHERE person_id = ?",
        person.id,
      );
      return {
        person: { id: person.id, name: person.name, ...account(person.name_key) },
        roster: roster.map((row) => ({
          academicYear: row.academic_year,
          name: row.name_as_recorded,
          projectPosition: row.project_position,
          semesterJoined: row.semester_joined,
          source: source(row),
        })),
        offices: (
          await rows<OfficeRow>(
            db,
            `SELECT ${officeColumns} FROM history_offices WHERE person_id = ? ORDER BY term, body, office`,
            person.id,
          )
        ).map(office),
        teams: teams(
          await rows<SeatRow>(
            db,
            `SELECT ${seatColumns} FROM history_seats WHERE person_id = ? ORDER BY term, client`,
            person.id,
          ),
        ),
        alumni: graduated
          ? {
              basis: graduated.basis,
              graduation: graduated.graduation,
              graduationYear: graduated.graduation_year,
              semesterJoined: graduated.semester_joined,
              ...(graduated.other_name ? { otherName: graduated.other_name } : {}),
              source: source(graduated),
              ...(graduated.evidence
                ? {
                    evidence: {
                      label: graduated.evidence,
                      ...(graduated.evidence_url ? { url: graduated.evidence_url } : {}),
                    },
                  }
                : {}),
            }
          : null,
        // Standing, studies and ways to reach the person, as far as this reader is told them.
        ...(reader.details === "none"
          ? {}
          : {
              details: await rows<Record<string, string | null>>(
                db,
                `SELECT ${detailColumns(reader.details).select} FROM history_details WHERE person_id = ? AND ${detailColumns(reader.details).some} ORDER BY recorded_in`,
                person.id,
              ),
            }),
      };
    }

    case "term": {
      const term = termOf(ask.semester);
      if (term === null)
        throw new HistoryError(400, 'Name a semester as "Fall 2025" or "Spring 2026".');
      return {
        semester: ask.semester.trim(),
        offices: (
          await rows<OfficeRow>(
            db,
            `SELECT ${officeColumns} FROM history_offices WHERE term = ? ORDER BY body, office, name_as_recorded`,
            term,
          )
        ).map(office),
        projects: (
          await rows<ProjectRow>(
            db,
            "SELECT semester, client, evidence, source_url FROM history_projects WHERE term = ? ORDER BY client",
            term,
          )
        ).map(project),
        teams: teams(
          await rows<SeatRow>(
            db,
            `SELECT ${seatColumns} FROM history_seats WHERE term = ? ORDER BY client, ${SEAT_ORDER}`,
            term,
          ),
        ),
      };
    }

    case "client": {
      if (nameKey(ask.q).length < 2)
        throw new HistoryError(400, "Give at least two letters of the client's name.");
      const projects = await rows<ProjectRow>(
        db,
        "SELECT semester, client, evidence, source_url FROM history_projects WHERE client_key LIKE ? ESCAPE '\\' ORDER BY term, client LIMIT ?",
        like(ask.q),
        HISTORY_PAGE + 1,
      );
      const seats = await rows<SeatRow>(
        db,
        `SELECT ${seatColumns} FROM history_seats WHERE client_key LIKE ? ESCAPE '\\' ORDER BY term, client, ${SEAT_ORDER} LIMIT ?`,
        like(ask.q),
        HISTORY_PAGE * 4 + 1,
      );
      return {
        // A search that matches more than this is too wide to be about one client.
        more: projects.length > HISTORY_PAGE || seats.length > HISTORY_PAGE * 4,
        projects: projects.slice(0, HISTORY_PAGE).map(project),
        teams: teams(seats.slice(0, HISTORY_PAGE * 4)),
      };
    }

    case "alumni": {
      const number = page(ask.page);
      const found = await rows<
        PersonRow & {
          basis: string;
          graduation: string | null;
          graduation_year: number | null;
          source_label: string | null;
          source_url: string;
        }
      >(
        db,
        `SELECT p.id, p.name, p.name_key, a.basis, a.graduation, a.graduation_year, a.source_label, a.source_url
         FROM history_alumni a JOIN history_people p ON p.id = a.person_id
         ORDER BY p.name_key LIMIT ? OFFSET ?`,
        HISTORY_PAGE + 1,
        (number - 1) * HISTORY_PAGE,
      );
      const { list, ...rest } = paged(found, number);
      return {
        ...rest,
        alumni: list.map((row) => ({
          id: row.id,
          name: row.name,
          ...account(row.name_key),
          basis: row.basis,
          graduation: row.graduation,
          graduationYear: row.graduation_year,
          source: source(row),
        })),
      };
    }

    case "notes":
      return {
        notes: await rows<{ slug: string; title: string; body: string }>(
          db,
          "SELECT slug, title, body FROM history_notes ORDER BY slug",
        ),
      };

    case "details": {
      if (reader.details === "none")
        throw new HistoryError(403, "This reader is not told people's details.");
      const number = page(ask.page);
      const where = (ask.recordedIn ?? "").trim();
      const columns = detailColumns(reader.details);
      const found = await rows<Record<string, string | null>>(
        db,
        `SELECT ${columns.select} FROM history_details WHERE (? = '' OR recorded_in = ?) AND ${columns.some} ORDER BY person_id, recorded_in LIMIT ? OFFSET ?`,
        where,
        where,
        HISTORY_PAGE + 1,
        (number - 1) * HISTORY_PAGE,
      );
      const { list, ...rest } = paged(found, number);
      return { ...rest, details: list };
    }

    case "tables": {
      if (reader.details !== "all")
        throw new HistoryError(403, "Only a Slice admin can read the roster's own tables.");
      const found = await rows<{
        name: string;
        recorded_in: string;
        source_row: string;
        cells: string;
      }>(db, "SELECT name, recorded_in, source_row, cells FROM history_tables ORDER BY id");
      return {
        tables: found.map((row) => ({
          name: row.name,
          recordedIn: row.recorded_in,
          sourceRow: row.source_row,
          cells: JSON.parse(row.cells) as string[],
        })),
      };
    }
  }
}

/**
 * The question an address asks: the part after ".../history" and what follows the question
 * mark. Throws HistoryError 404 for an address that asks nothing.
 */
export function askedAt(path: string, query: URLSearchParams): HistoryAsk {
  const parts = path
    .split("/")
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
  const number = query.has("page") ? Number(query.get("page")) : undefined;
  const [first, second, ...extra] = parts;
  if (extra.length === 0) {
    if (first === undefined) return { about: "overview" };
    if (first === "people" && second !== undefined) return { about: "person", id: second };
    if (first === "people") return { about: "people", q: query.get("q") ?? "", page: number };
    if (first === "terms" && second !== undefined) return { about: "term", semester: second };
    if (second === undefined) {
      if (first === "clients") return { about: "client", q: query.get("q") ?? "" };
      if (first === "alumni") return { about: "alumni", page: number };
      if (first === "details")
        return { about: "details", recordedIn: query.get("in") ?? "", page: number };
      if (first === "notes" || first === "tables") return { about: first };
    }
  }
  throw new HistoryError(404, "Slice's history has nothing at that address.");
}

/**
 * Slice's current members as the records are tied to them, by name: active members, and people
 * a Slice admin has invited, who are named on the roster before they first sign in. Someone who
 * has asked to join and is waiting for approval chose their own name, so no record is tied to
 * them, and neither is one tied to anyone suspended.
 */
export const currentMembers = <Member extends { id: string; name: string; status: string }>(
  members: readonly Member[],
  /** The address of a member's picture for this reader, where they have one it may be shown. */
  picture: (member: Member) => string | null = () => null,
): HistoryReader["members"] =>
  members
    .filter((member) => member.status === "active" || member.status === "invited")
    .map((member) => {
      const address = picture(member);
      return { id: member.id, name: member.name, ...(address ? { picture: address } : {}) };
    });

/** An answer, or a refusal with its words, ready to be sent as JSON. */
export interface HistoryAnswer {
  status: number;
  body: Record<string, unknown>;
}
/** Asks and answers, turning a refusal into its status and words. `ask` may itself refuse. */
export async function answerHistory(
  db: Database,
  ask: () => HistoryAsk,
  reader: HistoryReader,
): Promise<HistoryAnswer> {
  try {
    return { status: 200, body: await readHistory(db, ask(), reader) };
  } catch (error) {
    if (error instanceof HistoryError)
      return { status: error.status, body: { error: error.message } };
    throw error;
  }
}
