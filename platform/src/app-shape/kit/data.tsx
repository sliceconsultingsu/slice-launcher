// What an app keeps on Slice OS, for its screens. The app's server.ts names its lists and says
// who may see, add to, change and remove from each one; Slice OS's server side of the kit
// applies those rules (src/app-shape/server). A screen reads a list and changes it through
// this, and never decides for itself what a person may do: it is told, entry by entry.
import { useCallback, useEffect, useState } from "react";
import { onOpenPage } from "./where";

/**
 * An app's lists are for its members. A screen open to people outside Slice is told so without
 * Slice OS being asked, and sends what it collects to its own routes under /api/open/.
 */
const MEMBERS_ONLY = "This list is for members.";

/** One entry of a list: the fields the app gave it, and what Slice OS adds to every entry. */
export type Entry<T = Record<string, unknown>> = T & {
  id: number;
  /** Who added it. */
  by: { id: string; name: string };
  /** When it was added, and when it was last changed, if it was. */
  at: string;
  changed: string | null;
  /** What the person using the app may do with this entry. */
  can: { change: boolean; remove: boolean };
};

/** One of the app's lists, as a screen uses it. */
export interface Data<T = Record<string, unknown>> {
  /** The newest entries first. Null until Slice OS has answered. */
  rows: Entry<T>[] | null;
  /** Why the list could not be read, in words to show. Null when it was. */
  error: string | null;
  /** Whether there are older entries than these: `loadMore()` adds the next ones. */
  more: boolean;
  /** Whether the person using the app may add to the list. */
  canAdd: boolean;
  /** Each of these fails with an Error whose message says why, in words to show. */
  add(values: Partial<T>): Promise<Entry<T>>;
  change(id: number, values: Partial<T>): Promise<Entry<T>>;
  remove(id: number): Promise<void>;
  reload(): Promise<void>;
  loadMore(): Promise<void>;
}

type Listed<T> = { rows: Entry<T>[]; more: boolean; can?: { add?: boolean } };

/**
 * One call to the app's own server code. What it answers, or an Error in the server's words.
 * `fetcher` is the browser's own fetch unless a test hands in another.
 */
export async function ask<R>(
  path: string,
  method = "GET",
  body?: unknown,
  fetcher: typeof fetch = fetch,
): Promise<R> {
  if (onOpenPage()) throw new Error(MEMBERS_ONLY);
  let response: Response;
  try {
    response = await fetcher(path, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error("Slice OS could not be reached. Check your connection and try again.");
  }
  const answer = (await response.json().catch(() => null)) as { error?: unknown } | null;
  if (!response.ok)
    throw new Error(
      typeof answer?.error === "string" ? answer.error : "That did not work. Try again.",
    );
  return answer as R;
}

/** The address a list is read and added to at, and each entry under it. */
export const listAddress = (name: string) => `/api/data/${encodeURIComponent(name)}`;

type Found<T> = {
  at: string;
  rows: Entry<T>[] | null;
  more: boolean;
  canAdd: boolean;
  error: string | null;
};
const nothing = <T,>(at: string): Found<T> => ({
  at,
  rows: onOpenPage() ? [] : null,
  more: false,
  canAdd: false,
  error: onOpenPage() ? MEMBERS_ONLY : null,
});

/** The entries after one was added, changed or removed, without reading the list again. */
export const withEntry = <T,>(rows: Entry<T>[], entry: Entry<T>): Entry<T>[] =>
  rows.some((row) => row.id === entry.id)
    ? rows.map((row) => (row.id === entry.id ? entry : row))
    : [entry, ...rows];
export const withoutEntry = <T,>(rows: Entry<T>[], id: number): Entry<T>[] =>
  rows.filter((row) => row.id !== id);

/**
 * One of the lists the app's server.ts keeps, by name: `const tasks = useData("tasks")`.
 * Everyone who can open the app reads the same list, under the rules server.ts gives it.
 */
export function useData<T = Record<string, unknown>>(name: string): Data<T> {
  const at = listAddress(name);
  const [found, setFound] = useState<Found<T>>(() => nothing(at));
  const shown = found.at === at ? found : nothing<T>(at);
  const read = useCallback(
    async (showing: () => boolean) => {
      try {
        const answer = await ask<Listed<T>>(at);
        if (showing())
          setFound({
            at,
            rows: answer.rows,
            more: answer.more,
            canAdd: answer.can?.add === true,
            error: null,
          });
      } catch (error) {
        if (showing())
          setFound((was) => ({
            ...(was.at === at ? was : nothing<T>(at)),
            error: (error as Error).message,
          }));
      }
    },
    [at],
  );
  useEffect(() => {
    let showing = true;
    void read(() => showing);
    return () => {
      showing = false;
    };
  }, [read]);
  const update = (change: (rows: Entry<T>[]) => Entry<T>[]) =>
    setFound((was) => (was.at === at && was.rows ? { ...was, rows: change(was.rows) } : was));
  return {
    rows: shown.rows,
    error: shown.error,
    more: shown.more,
    canAdd: shown.canAdd,
    async add(values) {
      const { row } = await ask<{ row: Entry<T> }>(at, "POST", values);
      update((rows) => withEntry(rows, row));
      return row;
    },
    async change(id, values) {
      const { row } = await ask<{ row: Entry<T> }>(`${at}/${id}`, "PATCH", values);
      update((rows) => withEntry(rows, row));
      return row;
    },
    async remove(id) {
      await ask(`${at}/${id}`, "DELETE");
      update((rows) => withoutEntry(rows, id));
    },
    reload: () => read(() => true),
    async loadMore() {
      const last = shown.rows?.at(-1);
      if (!last || !shown.more) return;
      const answer = await ask<Listed<T>>(`${at}?before=${last.id}`);
      setFound((was) =>
        was.at === at && was.rows
          ? { ...was, rows: [...was.rows, ...answer.rows], more: answer.more }
          : was,
      );
    },
  };
}
