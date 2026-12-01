# Slice's history

Slice OS keeps Slice's own history in its database: who was a member in which academic year, who held which office, which clients Slice worked for and who was on each team, and who has graduated. Slice OS's pages, members' apps and members' AI all read the same records, so nobody keeps a copy of their own.

Status: the tables, the three ways of reading them and the loader are built. There is no page in Slice OS that shows the history yet, and nothing edits a record in place: the records change when an operator loads them again.

## What is kept

The tables are in `platform/migrations/0015_history.sql`, each with a comment on every column.

| Table              | One row is                                                                                                        | Who is told                                         |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `history_people`   | A name that appears anywhere in the records                                                                       | Members                                             |
| `history_roster`   | A person on one academic year's roster, with their project position and the semester they joined                  | Members                                             |
| `history_offices`  | A person holding an office in one semester                                                                        | Members                                             |
| `history_projects` | A client or project recorded for one semester                                                                     | Members                                             |
| `history_seats`    | A person on a client's team in one semester                                                                       | Members                                             |
| `history_alumni`   | A person recorded as graduated, or as likely to have                                                              | Members                                             |
| `history_notes`    | Written history: how Slice began, and what the records do not cover                                               | Members                                             |
| `history_details`  | What a roster or the alumni book says beyond a person's place in Slice: standing, studies, and ways to reach them | Slice's admins, and an app a Slice admin has chosen |
| `history_tables`   | Tables copied from a roster as they stand, where their meaning is not worked out yet                              | Slice's admins only                                 |
| `history_loads`    | Each time the tables were filled, and from what                                                                   | Members (the newest one)                            |

Three rules hold for every record.

- **It says where it came from.** Each row carries the link to its source, and where the record gives them, the document's name and the place in it.
- **Names and titles are kept as written.** A row keeps the name as its source wrote it. Two spellings of one person are two people: nobody is merged by guesswork. A person's ID is made from their name, so it is the same after every load and an app can keep it.
- **A record is not an account.** A person in the records is tied to a Slice account only when exactly one active or invited member has the same name (an invited member is named by a Slice admin before they first sign in; someone waiting for approval chose their own name and is tied to nothing), and that is worked out each time someone reads. A record gives nobody access to anything.

"Members" above means active members who are shown the member directory, which an ordinary member is ([membership](membership.md)).

## Reading it

There is one set of questions, asked three ways.

| Question                                    | From a Slice OS page             | From a member app's page             | From an AI (`slice_history`) |
| ------------------------------------------- | -------------------------------- | ------------------------------------ | ---------------------------- |
| What is covered, and when it was loaded     | `/api/history`                   | `/__slice/history`                   | `about: "overview"`          |
| People, by part of a name                   | `/api/history/people?q=`         | `/__slice/history/people?q=`         | `about: "people"`, `q`       |
| Everything recorded about one person        | `/api/history/people/<id>`       | `/__slice/history/people/<id>`       | `about: "person"`, `id`      |
| One semester's officers, projects and teams | `/api/history/terms/Fall%202025` | `/__slice/history/terms/Fall%202025` | `about: "term"`, `semester`  |
| One client across semesters                 | `/api/history/clients?q=`        | `/__slice/history/clients?q=`        | `about: "client"`, `q`       |
| People who have graduated                   | `/api/history/alumni`            | `/__slice/history/alumni`            | `about: "alumni"`            |
| The written history                         | `/api/history/notes`             | `/__slice/history/notes`             | `about: "notes"`             |
| A roster's own tables                       | `/api/history/tables` (admins)   | never                                | `about: "tables"` (admins)   |

Lists come 50 at a time. An answer says `more` when there is another page, asked for with `page`. A search is part of a name, matched without regard to capitals, accents or punctuation.

**Who is told what.**

- **A Slice OS page and an AI** are told the history when the person is an active member who is shown the member directory. A Slice admin is also told each person's `details` and the roster's own tables.
- **A member app's page** is told the history under the same rule as [the firm's positions and teams](member-apps.md#what-an-app-can-be): only when the person using the app, and every owner and editor of that app, is shown the member directory. An app's code is written by the people who run it, so anything its page is told, they could keep. For the same reason an app is told nothing from `details` and never the roster's tables, even when a Slice admin is the one using it, unless a Slice admin has chosen that app: see [people's details](#peoples-details-for-a-chosen-app).
- **An app's server code** reads the history by asking `https://slice.internal/history/...`, with the same addresses and answers as a page. That is no real site: every call an app's code makes goes to the outbound Worker (`platform/outbound/index.js`), which passes this one to Slice OS with what Slice OS itself said about the request the code is answering: which app, and for which member. Slice OS works the rest out again: that the app exists, that the member is active and may open it, and the rule above. Every other call the code makes is still refused.

**For a skill.** A skill is text, so it cannot query anything itself. Its instructions tell the AI reading it to call `slice_history`, and the skill carries only what the tool does not have.

## People's details, for a chosen app

What `history_details` holds is told to Slice's admins. A Slice admin can also say that one app is told it, on that app's page in Slice OS under **People's details**. Nobody else can, the people who run the app included, and no AI can. The choice is about the app, so it outlasts a new version, and it is recorded in the activity history with who made it.

There are two levels, because what a page is told reaches the browser of the person using the app, whatever the page then shows.

| Level       | What is added                                                                                                                                                                        | Who is told                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| **Offered** | What people gave so members could reach them, and their studies and work: alumni email, LinkedIn, grade, college, majors, minors, expected graduation, employer, job title, industry | The app's pages and its server code                |
| **All**     | The rest: standing, birthday, school and personal email, phone, Instagram                                                                                                            | The app's server code only, never one of its pages |

At either level a page reads `/__slice/history/details` (a page at a time, for one roster year or the alumni records with `?in=`), and each person's answer carries their `details`. With **All**, the app's server code decides who is shown the private fields, from the powers Slice OS tells it the person holds. Slice OS cannot check what an app does with what its server code was told: choose **All** only for an app whose owners you would trust with the roster itself.

**Pictures.** An app that is told people's details is also shown the Slice OS picture of a person in the history who is tied to an account, at `/__slice/pictures/<member ID>` on the app's own address, which is the `picture` in that person's answer. It is asked for by member ID, so the app never learns the name a picture is stored under, and the answer is kept for an hour at most. Nothing is copied from anywhere else.

## Loading it

The records are real people's, and this repository is public, so they are never in it. They are kept as files outside the repository and loaded by an operator.

1. Put the files in a folder outside the repository. They are the reference files of the history skill, under their own names; `scripts/history-load.mjs` lists the ones it knows.
2. Make the SQL:

   ```sh
   node scripts/history-load.mjs <folder> --source "<where the files came from>" --out <file.sql>
   ```

   It prints how many rows each table gets, how many repeated roster rows it merged, and any file it did not know. It prints no names. It stops without writing anything if a semester cannot be placed in time or a record has no source.

3. Run the SQL against the database, following [migrations](migrations.md) for a recovery point first, then delete the file:

   ```sh
   cd platform
   pnpm exec wrangler d1 execute slice-membership --remote --file <file.sql>
   ```

A load replaces everything in the history tables and adds a row to `history_loads`. It touches no other table. Loading the same files twice gives the same records and the same IDs.

How a file's columns become rows is in the script, one block per file. A roster's project position is told to members as written, except where the column says a person was inactive: that is their standing, so it is kept with the details. Where two files say the same thing (a year's short membership list and its full roster), the full one is read first and the other fills in only what is missing.

## What this does not do

- **No page shows it.** The history can be read by an app, an AI and Slice OS's own address, and nothing in Slice OS draws it yet.
- **No record can be corrected in place.** A correction is made in the files and loaded again.
- **The tie to an account is by name, so it is a convenience, not proof.** A member can change the name on their own account. An app must not give anyone a power because a record is tied to their account.
- **Nobody is merged.** "Sam Example" and "Samuel Example" are two people until the source files agree on one spelling.
- **It is not who is in Slice now.** Current members, positions and project teams are the membership records ([membership](membership.md)). The history repeats the current year as its sources wrote it, and the two can disagree.

## What has been checked

`platform/src/history/history.test.ts` runs made-up files through the loader into a local database and reads every question back, including that nothing a member is told carries a detail and that a load replaces the one before. `front-door.test.ts` and `mcp.test.ts` cover who an app's page and an AI are told. `scripts/history-load.test.mjs` covers the file reading.

`front-door.test.ts` also covers a chosen app: that a page is never told a private field at either level, that pictures follow the same rule as the history, and each refusal an app's server code can meet. `scripts/outbound.test.mjs` covers the outbound Worker.

Not checked by the tests: a real AI app calling `slice_history`, and an app's server code reading the history through the outbound Worker, which cannot run on a developer's computer.
