// What is counted inside an app for the people who run it (docs/membership.md, "App use"): each
// showing of a screen, which the kit reports itself, and whatever the app names in its app.json
// under "events" and reports with track(). Slice OS checks every name against the app, keeps
// totals, and shows them in Manage. Counting never waits and never fails the app. Nothing is
// counted on a screen open to people outside Slice, where there is nobody to count.
import { onOpenPage } from "./where";

function tell(what: string) {
  if (onOpenPage()) return;
  try {
    void fetch(`/__slice/count?${what}`, { method: "POST", keepalive: true })
      .then(async (answer) => {
        if (answer.ok) return;
        // A name the app does not list is said where the person building it will see it.
        const said = (await answer.json().catch(() => null)) as { error?: unknown } | null;
        if (typeof said?.error === "string") console.warn(said.error);
      })
      .catch(() => {});
  } catch {
    // Nowhere to report to, as in a test. Nothing is counted.
  }
}

/** Says one of the app's screens was shown. The kit calls this; an app does not. */
export const screenShown = (name: string) => tell(`screen=${encodeURIComponent(name)}`);

/**
 * Counts something a person did, by a name the app's app.json lists under "events":
 * `track("task_closed")`. The people who run the app are shown how often it happened and for how
 * many people. A name that is not listed is not counted, and the browser's console says so.
 */
export function track(name: string) {
  tell(`event=${encodeURIComponent(name)}`);
}
