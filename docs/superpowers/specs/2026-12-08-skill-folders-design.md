# Skill folders

**Asked for:** December 8, 2026, by Ivan, after 41 open-source skills were added beside Slice's own: "group skills into folders. There should be a slice folder too." Asked whether he wanted questions first, he answered "just design", so every choice below is the designer's unless marked as his.

## Why

Each tab lists its skills under **Skills** in one alphabetical grid. With three skills that was fine; with 45 it is a long scroll of cards whose names mean little until read (Ansoff matrix, Board deck builder, Change management…). A member looking for "something to help with the proposal" has to read every card. The firm's own skills, the ones that say how Slice does things, sit in the same grid as a copy of someone else's SWOT skill and look no different.

## What it is

- **Folders, his:** skills are grouped into folders on the launcher.
- **A Slice folder, his:** one folder holds the firm's own skills.
- A folder is a **firm-wide list kept in code**, like the use cases in `platform/src/membership/use-cases.ts`: an ID, a name and one line about it. Owners pick from it; nobody types a new folder. So two skills on the same subject are never filed under two spellings, and the list stays short. Adding or renaming a folder is a small pull request.
- **One folder per skill.** Unlike use cases (up to three), a skill is in one folder or in none. A folder is where a thing lives; a tag is what it is for. Both stay.
- Folders are **for skills only**. Apps keep their grid; Ivan has said he wants a crowded launcher of many apps, and nothing here changes how apps are shown.

## The folders

| ID             | Name               | One line                                        | Starts with                                                                                                                                                         |
| -------------- | ------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `slice`        | Slice              | The firm's own way of doing things.             | Status Reports, Slice organization history                                                                                                                          |
| `strategy`     | Strategy           | Frameworks for a client's position and choices. | SWOT analysis, Porter's five forces, PESTLE analysis, Ansoff matrix, Pre-mortem, Change management, Stakeholder map                                                 |
| `research`     | Research           | Markets, competitors and customers.             | Market sizing, Competitor analysis, Competitive intelligence, Survey design, Personas, Customer research                                                            |
| `finance`      | Finance            | Statements, models and valuation.               | Financial analyst, DCF model, Comparable company analysis, Three-statement model, Competitive landscape deck                                                        |
| `winning-work` | Winning work       | Finding clients and writing what wins them.     | Account research, Prospecting, Outreach drafts, Cold email, Proposal builder, Contract and proposal writer, Grant and RFP writer, NIH grants                        |
| `delivery`     | Running projects   | Plans, status, process and meetings.            | Senior project manager, Status report (general), Process mapper, Process documentation, Meeting summary, Meeting analyzer, Onboarding plan, Internal communications |
| `marketing`    | Marketing          | Social, content and analytics.                  | Social media, Content strategy, Marketing analytics                                                                                                                 |
| `writing`      | Writing and slides | Decks, pages and clear words.                   | Board deck builder, Web slides, Humanizer, Prompt master, software-ui-skill                                                                                         |

A skill in no folder is shown under **Other**, last.

**The Slice folder is a mark of the firm's own.** Only a Slice admin can put a skill in it or take one out, because it tells every member "this is how Slice does it". An owner who is not an admin does not see it offered. The other folders are any owner's choice.

## How it looks

On every tab, the **Skills** section shows **folder tiles** instead of skill cards, in the order of the list: Slice first, then the rest, Other last. A tile is the size of an app card and shows the folder's name, its line, how many skills it holds on that tab, and the icons of its first three skills. A folder with no skills on a tab is not shown on that tab.

Choosing a folder opens it in place: the section heading becomes **Skills › Strategy** with **All folders** to go back, and the folder's skills are shown as the cards they are today. The address gains `?folder=strategy`, so the browser's back button closes it and the link can be shared. The tab counts are unchanged.

**A search or a use-case filter shows skills, not folders.** While a word is typed or a use case is picked, the Skills section lists every matching skill as a card, as today, each card carrying its folder's name as a small label. A folder never hides a match.

Folders are how skills are shown under **Group by: App or skill**, the launcher's default. The other groupings (Use case, Owner, Nothing) list skills as cards, as they do today, so someone who prefers one list still has it.

On a **skill's page**, its folder is named under **Details**, and the bar's way back returns to that folder on the launcher.

## Setting a skill's folder

- **Settings:** under **What it is for**, a skill's owners get **Folder**, a choice of the list (Slice only for an admin) and **None**. Saved with the rest of the settings, by the same `app.update` command, as a new optional `folder` field. Left out by an older page, the skill keeps its folder, as `uses` does.
- **Its AI:** `slice_skill_create` takes an optional `folder`; the builder's guide tells the AI to ask which folder fits. An AI cannot choose `slice`. Changing the folder later is done in Settings; no new tool.
- **Kept in the app's settings**, beside `uses`, so no database migration is needed.
- `folder` on an app (not a skill) is refused.

## The 41 added skills and Slice's own

Once this ships, the folders above are set from a Slice admin's session through `app.update`, the same path Settings takes. The list of which skill goes where is the table above and is kept in the slice-firm-skills repository's `skills.json` so it can be reapplied.

## Not doing

- Folders inside folders, folders a member makes, or a member's personal arrangement.
- Folders for apps.
- Changing who can open or add a skill: a folder changes only where it is shown.

## Risks

- A list kept in code means a new folder waits for a release. Acceptable while there are eight; revisit if owners keep asking for one that is missing.
- "Slice" as a folder name sits beside "Slice apps" as a tab name. The line under it ("The firm's own way of doing things") is there to tell them apart.

## Checking it

Unit tests for the folder list, the Slice-admin rule, `app.update` with and without `folder`, and the launcher's grouping (folders, opened folder, search showing skills). The launcher in a browser at desktop and phone widths, light and dark. On the live site: set the folders, open each, search, and the back button.

Mockup: [folders, an opened folder, and a search](../../images/skills/folders-mockup.png).
