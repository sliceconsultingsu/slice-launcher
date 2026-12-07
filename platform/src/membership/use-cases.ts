// What an app is for, in Slice's own words: the use cases an app's owners can tag it with, so the
// launcher can be narrowed and grouped by them. The list is the firm's and is kept here; an app
// is tagged with IDs from it, so a renamed use case renames itself everywhere.

/** Every use case, in the order they are offered and listed. */
export const USE_CASES = [
  { id: "recruiting", name: "Recruiting" },
  { id: "client-work", name: "Client work" },
  { id: "operations", name: "Operations" },
  { id: "alumni", name: "Alumni" },
  { id: "marketing", name: "Marketing" },
  { id: "training", name: "Training" },
] as const;

export type UseCaseId = (typeof USE_CASES)[number]["id"];

/** The IDs alone, for checking what a save sends. */
export const USE_CASE_IDS = USE_CASES.map((item) => item.id) as [UseCaseId, ...UseCaseId[]];

/** How many use cases one app can have. A tag on everything narrows nothing. */
export const MOST_USE_CASES = 3;

/** A use case's name, or null for an ID that is no longer on the list. */
export const useCaseName = (id: string): string | null =>
  USE_CASES.find((item) => item.id === id)?.name ?? null;

/** The IDs given that are on the list, each once, in the list's order. */
export const knownUseCases = (ids: readonly string[] = []): UseCaseId[] =>
  USE_CASE_IDS.filter((id) => ids.includes(id));
