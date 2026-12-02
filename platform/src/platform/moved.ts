// Built-in apps that have moved out of Slice OS into a member app (docs/member-apps.md, "A
// built-in app that has moved"). A moved app is no longer served, listed or offered to an AI from
// here: its pages lead to the app that replaced it. The list is a setting, so moving an app back
// is one line and no code. Its code stays in the repository until it is removed in its own change.
import { validAppId } from "../member-apps/rules";

/** From "alumni:alumni-directory, old:new" to each old ID and the member app that replaced it. */
export function parseMoved(setting: unknown): ReadonlyMap<string, string> {
  const moved = new Map<string, string>();
  if (typeof setting !== "string") return moved;
  for (const pair of setting.split(",")) {
    const [from, to, ...rest] = pair.split(":").map((part) => part.trim());
    // Anything that is not two plain app IDs is ignored: a mistake here must never redirect
    // people somewhere unexpected.
    if (!from || !to || rest.length > 0 || !validAppId(from) || !validAppId(to) || from === to)
      continue;
    moved.set(from, to);
  }
  return moved;
}

/**
 * From "example, other" to the built-in apps that are switched off: the example app that Slice
 * OS's own checks use is one, on the live site. Anything that is not a plain app ID is ignored.
 */
export function parseHidden(setting: unknown): ReadonlySet<string> {
  if (typeof setting !== "string") return new Set();
  return new Set(
    setting
      .split(",")
      .map((part) => part.trim())
      .filter((id) => validAppId(id)),
  );
}

/** The built-in apps Slice OS does not serve, list or offer to an AI: moved ones and hidden ones. */
export const notServed = (
  moved: ReadonlyMap<string, string>,
  hidden: ReadonlySet<string>,
): ReadonlySet<string> => new Set([...moved.keys(), ...hidden]);

/** Everything in a catalog that is still served. */
export const staying = <App extends { id: string }>(
  catalog: readonly App[],
  unserved: ReadonlySet<string>,
): App[] => catalog.filter((app) => !unserved.has(app.id));
