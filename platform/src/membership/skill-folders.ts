// Where a skill (docs/skills.md) is filed on the launcher: the folders its owners can choose
// from. The list is the firm's and is kept here, as the use cases are, so two skills on one
// subject are never filed under two spellings. A skill is in one folder or in none.

/** Every folder, in the order the launcher shows them. */
export const SKILL_FOLDERS = [
  { id: "slice", name: "Slice", about: "The firm's own way of doing things." },
  { id: "strategy", name: "Strategy", about: "Frameworks for a client's position and choices." },
  { id: "research", name: "Research", about: "Markets, competitors and customers." },
  { id: "finance", name: "Finance", about: "Statements, models and valuation." },
  {
    id: "winning-work",
    name: "Winning work",
    about: "Finding clients and writing what wins them.",
  },
  { id: "delivery", name: "Running projects", about: "Plans, status, process and meetings." },
  { id: "marketing", name: "Marketing", about: "Social, content and analytics." },
  { id: "writing", name: "Writing and slides", about: "Decks, pages and clear words." },
] as const;

export type SkillFolderId = (typeof SKILL_FOLDERS)[number]["id"];

/** The IDs alone, for checking what a save sends. */
export const SKILL_FOLDER_IDS = SKILL_FOLDERS.map((item) => item.id) as [
  SkillFolderId,
  ...SkillFolderId[],
];

/**
 * The folder that marks a skill as the firm's own. Only a Slice admin can put a skill in it or
 * take one out, because it tells every member "this is how Slice does it".
 */
export const SLICE_FOLDER: SkillFolderId = "slice";

/** What the launcher calls the skills in no folder. */
export const NO_FOLDER = { id: "other", name: "Other", about: "Skills not filed in a folder." };

/** The folder with this ID, or null for one that is not on the list. */
export const skillFolder = (id: string | null | undefined) =>
  SKILL_FOLDERS.find((item) => item.id === id) ?? null;

/** The ID if it is on the list, or undefined. */
export const knownSkillFolder = (id: string | null | undefined): SkillFolderId | undefined =>
  skillFolder(id)?.id;

/** The folders this person may choose for a skill: Slice only for a Slice admin. */
export const foldersFor = (admin: boolean) =>
  SKILL_FOLDERS.filter((item) => admin || item.id !== SLICE_FOLDER);
