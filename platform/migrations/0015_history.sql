-- Slice's history (docs/history.md): who was a member in which year, who held which office, which
-- clients Slice worked for and who was on each team, and who has graduated. Every row says where
-- it was recorded, and names are kept as the source wrote them.
--
-- The tables are filled by an operator from files kept outside this repository
-- (scripts/history-load.mjs). A load replaces everything in them. Adding these tables changes
-- nobody's access and no existing record.

-- One row each time the tables were filled. The newest row describes what is in them now.
CREATE TABLE history_loads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  loaded_at TEXT NOT NULL, -- When the load was made, as an ISO time.
  source TEXT NOT NULL, -- Where the files came from, such as "skill s-example, version 3".
  row_count INTEGER NOT NULL CHECK (row_count >= 0) -- Rows written across the other tables.
);

-- One row per name that appears anywhere in the records. Two spellings of one person are two
-- rows: the records are kept as written, and nobody is merged by guesswork.
CREATE TABLE history_people (
  id TEXT PRIMARY KEY, -- Made from name_key, so it is the same after every load.
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160), -- The name as most recently recorded.
  name_key TEXT NOT NULL UNIQUE CHECK (length(name_key) > 0 AND name_key = lower(name_key)) -- name in lower case, without accents or punctuation.
);

-- A person on the roster of one academic year.
CREATE TABLE history_roster (
  person_id TEXT NOT NULL REFERENCES history_people(id),
  academic_year TEXT NOT NULL, -- As recorded, such as "2025–26".
  year_start INTEGER NOT NULL CHECK (year_start BETWEEN 2000 AND 2100), -- The year it began, for sorting.
  name_as_recorded TEXT NOT NULL,
  project_position TEXT, -- As recorded, such as "PM" or "Consultant"; NULL when the roster says nothing.
  semester_joined TEXT, -- As the person reported it, such as "Fall 2024"; NULL when not recorded.
  source_url TEXT NOT NULL,
  PRIMARY KEY (person_id, academic_year)
);

-- What a roster or the alumni contact book says about a person beyond their place in Slice:
-- standing, studies and ways to reach them. Shown to Slice's admins only (docs/history.md).
CREATE TABLE history_details (
  person_id TEXT NOT NULL REFERENCES history_people(id),
  recorded_in TEXT NOT NULL, -- The academic year of the roster, or the name of another source.
  activity_status TEXT, -- As recorded, such as "Active" or "Inactive 2+".
  grade TEXT,
  home_college TEXT,
  majors TEXT,
  minors TEXT,
  expected_graduation TEXT, -- An estimate the person gave, such as "Spring 2027".
  birthday TEXT,
  school_email TEXT,
  school_gmail TEXT,
  personal_email TEXT,
  alumni_email TEXT, -- The address an alumnus gave for members to write to.
  phone TEXT,
  linkedin TEXT,
  instagram TEXT,
  company TEXT,
  job_title TEXT,
  industry TEXT,
  updated TEXT, -- When the source says the entry was last brought up to date.
  source_url TEXT NOT NULL,
  PRIMARY KEY (person_id, recorded_in)
);

-- A person holding an office in one semester.
CREATE TABLE history_offices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  semester TEXT NOT NULL, -- Such as "Fall 2025".
  term INTEGER NOT NULL, -- Twice the year, plus one for fall: semesters sort by it.
  body TEXT NOT NULL, -- As recorded, such as "Executive Board".
  office TEXT NOT NULL, -- As recorded, such as "VP of Operations".
  person_id TEXT NOT NULL REFERENCES history_people(id),
  name_as_recorded TEXT NOT NULL,
  source_label TEXT, -- The document's name, when the record gives one.
  source_location TEXT, -- Where in the document, such as "Slide 4".
  source_url TEXT NOT NULL
);
CREATE INDEX history_offices_term ON history_offices(term);
CREATE INDEX history_offices_person ON history_offices(person_id);

-- A client or project recorded for one semester. One client can have several in a term.
CREATE TABLE history_projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  semester TEXT NOT NULL,
  term INTEGER NOT NULL,
  client TEXT NOT NULL, -- The client or project as recorded.
  client_key TEXT NOT NULL, -- client in lower case, without accents or punctuation, for finding it.
  evidence TEXT, -- What shows the project existed, such as "Project folder".
  source_url TEXT NOT NULL
);
CREATE INDEX history_projects_term ON history_projects(term);

-- A person on a client's team in one semester. The client is written as that source wrote it,
-- which is not always how the project's own folder is named.
CREATE TABLE history_seats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  semester TEXT NOT NULL,
  term INTEGER NOT NULL,
  client TEXT NOT NULL,
  client_key TEXT NOT NULL,
  person_id TEXT NOT NULL REFERENCES history_people(id),
  name_as_recorded TEXT NOT NULL,
  role TEXT NOT NULL, -- As recorded, such as "Project manager" or "Credited on final presentation".
  role_kind TEXT NOT NULL CHECK (role_kind IN ('pm', 'junior-pm', 'member')), -- role, as one of Slice's team roles.
  as_of TEXT, -- The date the list was made, when the record gives one.
  source_label TEXT,
  source_location TEXT,
  source_url TEXT NOT NULL
);
CREATE INDEX history_seats_term ON history_seats(term);
CREATE INDEX history_seats_person ON history_seats(person_id);

-- A person recorded as having graduated, or as likely to have.
CREATE TABLE history_alumni (
  person_id TEXT PRIMARY KEY REFERENCES history_people(id),
  basis TEXT NOT NULL, -- Why they are counted, as recorded: listed as an alumnus, or only likely.
  graduation TEXT, -- As recorded: a year, or a term such as "Spring 2025".
  graduation_year INTEGER CHECK (graduation_year IS NULL OR graduation_year BETWEEN 1950 AND 2100),
  semester_joined TEXT, -- As recorded, when the source says when they joined Slice.
  other_name TEXT, -- Another name the source uses for the same person.
  source_label TEXT,
  source_url TEXT NOT NULL,
  evidence TEXT, -- What else supports the entry, when the record says.
  evidence_url TEXT
);

-- Written history: how Slice began, and what the records do and do not cover.
CREATE TABLE history_notes (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL -- Markdown.
);

-- Tables copied from a roster as they stand, where their meaning is not yet worked out. Shown
-- to Slice's admins only.
CREATE TABLE history_tables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, -- Which table, such as "roster-leadership-tables".
  recorded_in TEXT NOT NULL, -- The roster year.
  source_row TEXT NOT NULL,
  cells TEXT NOT NULL CHECK (json_valid(cells)) -- The row's cells, as a JSON list of strings.
);
