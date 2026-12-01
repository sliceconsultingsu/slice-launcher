// How every app in the shape starts: Slice OS's entry (src/app-shape/page.ts) hands the app's
// screens to start(), which shows the one for the address and changes it when the person moves.
import type { ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { Link, Page, useScreen } from "./index";

export type Screens = Readonly<Record<string, { default?: ComponentType }>>;

/** The screen an address is: "/" is the first screen, "/tasks" is "tasks". Null for any other. */
export function screenFor(address: string, screens: Screens): ComponentType | null {
  const name = address === "/" ? "home" : address.replace(/^\/|\/$/g, "");
  return (Object.hasOwn(screens, name) && screens[name].default) || null;
}

/** The app: the screen for the address, or a plain page saying there is none. */
export function App({ screens }: { screens: Screens }) {
  const Screen = screenFor(useScreen(), screens);
  if (Screen) return <Screen />;
  return (
    <Page title="There is no page here.">
      <p>
        <Link to="/">Go to the first screen</Link>
      </p>
    </Page>
  );
}

export function start(screens: Screens) {
  createRoot(document.getElementById("app")!).render(<App screens={screens} />);
}
