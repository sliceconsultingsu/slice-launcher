// Starting an app from the launcher's plus button (docs/member-apps.md): what a new app is called,
// the address it gets, and which empty app a second press goes back to. Kept apart from React so
// it can be tested directly. The server checks every create; this only decides what to ask for.
import type { Command, View } from "../membership/contracts";
import type { NeedsProfile } from "../membership/membership-client";

/** What a new app says it is for until the person's AI gives it a first version. */
export const BLANK_PURPOSE = "A new, empty app.";

const UNTITLED = /^Untitled Project ([1-9]\d*)$/;

/** Whether an app still has the name it was started with. */
export const isUntitled = (name: string) => UNTITLED.test(name);

/** "Untitled Project N", with the lowest number none of these names already uses. */
export function untitledName(names: readonly string[]): string {
  const used = new Set(names.map((name) => Number(UNTITLED.exec(name)?.[1] ?? 0)));
  let number = 1;
  while (used.has(number)) number += 1;
  return `Untitled Project ${number}`;
}

// No vowels, so six of them never spell a word, and none of 0, 1, l or o, which are misread.
const SIGNS = "bcdfghjkmnpqrstvwxz23456789";

/**
 * An address that says nothing about the app, such as "p-7k2m9q". An app keeps its address for
 * good, and a new one has no name worth keeping, so the address is never made from a name.
 */
export function neutralId(
  random: (count: number) => Uint8Array = (count) => crypto.getRandomValues(new Uint8Array(count)),
): string {
  let signs = "";
  while (signs.length < 6) {
    // Five bits of a byte pick a sign, and a byte that points past the last sign is thrown away,
    // so every sign is as likely as any other. A remainder would favor the first few.
    for (const value of random(6 - signs.length)) signs += SIGNS[value & 31] ?? "";
  }
  return `p-${signs}`;
}

/** The apps this person is named as an owner of, which is what "theirs" means on the launcher. */
const mine = (view: View) =>
  view.apps.filter(
    (app) => app.member?.manage && app.member.kind !== "skill" && app.role === "owner",
  );

/**
 * An app this person started and never built on: nothing published and the name it was given.
 * The plus button opens it again, so pressing plus twice does not use up two of their apps.
 */
export function blankApp(view: View): string | null {
  const blank = mine(view)
    .filter((app) => app.member!.manage!.latest === 0 && isUntitled(app.member!.name))
    .sort((a, b) => a.member!.name.localeCompare(b.member!.name, "en", { numeric: true }));
  return blank[0]?.id ?? null;
}

/** Why this person cannot start another app just now, or null when they can. */
export function startProblem(view: View): string | null {
  if (!view.appHost || !view.making) return "Making apps is switched off for now.";
  const { used, most } = view.making;
  return most !== null && used >= most
    ? `You have ${most} apps, the most one member can have. Delete one from its Settings first, or ask a Slice admin.`
    : null;
}

/** The change that starts a new, empty app for this person. */
export function startCommand(view: View, id: string): Command {
  return {
    type: "memberapp.create",
    id,
    name: untitledName(mine(view).map((app) => app.member!.name)),
    description: BLANK_PURPOSE,
  };
}

type Loaded = View | NeedsProfile;

/**
 * Finds this person's empty app, or makes one, and answers its ID. A refusal because something
 * changed in the meantime (someone else saved first, or the address was taken) is tried again
 * from the latest membership; anything else is passed on in the server's words.
 */
export async function startApp(
  view: View,
  deps: {
    save: (revision: number, command: Command) => Promise<View>;
    load: () => Promise<Loaded>;
    /** Whether a failed save was refused because something else changed first. */
    changed: (error: unknown) => boolean;
    id?: () => string;
  },
): Promise<string> {
  let current = view;
  for (let attempt = 0; ; attempt += 1) {
    const existing = blankApp(current);
    if (existing) return existing;
    const problem = startProblem(current);
    if (problem) throw new Error(problem);
    const id = (deps.id ?? neutralId)();
    try {
      await deps.save(current.revision, startCommand(current, id));
      return id;
    } catch (error) {
      if (attempt >= 2 || !deps.changed(error)) throw error;
      const latest = await deps.load();
      if ("needsEnrollment" in latest) throw error;
      current = latest;
    }
  }
}
