// How an app's open page starts: the page under /open/ that is served to people outside Slice
// (docs/member-apps.md, "Pages open to people outside Slice"). Slice OS's second entry
// (src/app-shape/page.ts) hands the app's open screens to startOpen(), which draws the one for
// the address in a plain frame: no bar, no sections and no link into Slice OS. Nobody is
// identified here, so the kit asks Slice OS nothing on this page.
import type { ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { Page, useScreen } from "./index";
import type { Screens } from "./start";
import { markOpen } from "./where";

export { onOpenPage } from "./where";

/**
 * The open screen an address is: "/open" is the first one, "/open/form" is "form". Null for any
 * other address, and for every address of the member side.
 */
export function openScreenFor(address: string, screens: Screens): ComponentType | null {
  const found = /^\/open(?:\/([^/]*))?\/?$/.exec(address);
  if (!found) return null;
  const name = found[1] || "home";
  return (Object.hasOwn(screens, name) && screens[name].default) || null;
}

/**
 * The line at the foot of every open page. The app's own code shares the page and could hide
 * it, so it is a courtesy to the visitor and not a protection.
 */
export const OPEN_FOOT =
  "A page made by a member of Slice Consulting. Nobody at Slice will ask for your password here.";

/** The open page: the screen for the address, or a plain page saying there is none, and the foot. */
export function OpenApp({ screens }: { screens: Screens; about: { name: string } }) {
  const Screen = openScreenFor(useScreen(), screens);
  return (
    <div className="slice-open">
      {Screen ? <Screen /> : <Page title="There is no page here." />}
      <p className="slice-open-foot">{OPEN_FOOT}</p>
    </div>
  );
}

/** What the app says about itself is its name, which the page's title already carries. */
export function startOpen(screens: Screens, about: { name: string }) {
  markOpen();
  createRoot(document.getElementById("app")!).render(<OpenApp screens={screens} about={about} />);
}
