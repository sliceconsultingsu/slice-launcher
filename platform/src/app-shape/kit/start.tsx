// How every app in the shape starts: Slice OS's entry (src/app-shape/page.ts) hands the app's
// screens, and what the app says about itself, to start(), which shows the screen for the
// address inside the app's frame and changes it when the person moves.
import { useEffect, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { screenShown } from "./count";
import { Frame, screenAt } from "./frame";
import { Link, Page, useScreen } from "./index";
import type { AppAbout } from "./names";

export type Screens = Readonly<Record<string, { default?: ComponentType }>>;

/** The screen an address is: "/" is the first screen, "/tasks" is "tasks". Null for any other. */
export function screenFor(address: string, screens: Screens): ComponentType | null {
  const name = address === "/" ? "home" : address.replace(/^\/|\/$/g, "");
  return (Object.hasOwn(screens, name) && screens[name].default) || null;
}

/** The screen for the address, or a plain page saying there is none. */
function Shown({ screens }: { screens: Screens }) {
  const address = useScreen();
  const Screen = screenFor(address, screens);
  // Each screen a person is shown is counted, for the people who run the app: once when they
  // arrive at it, however they got there.
  const name = Screen ? screenAt(address) : null;
  useEffect(() => {
    if (name) screenShown(name);
  }, [name]);
  if (Screen) return <Screen />;
  return (
    <Page title="There is no page here.">
      <p>
        <Link to="/">Go to the first screen</Link>
      </p>
    </Page>
  );
}

/**
 * The app. With `about` it is drawn in its frame; an app published before the frame existed
 * hands over its screens alone and is drawn as it always was.
 */
export function App({ screens, about }: { screens: Screens; about?: AppAbout }) {
  if (!about) return <Shown screens={screens} />;
  return (
    <Frame about={about}>
      <Shown screens={screens} />
    </Frame>
  );
}

export function start(screens: Screens, about?: AppAbout) {
  createRoot(document.getElementById("app")!).render(<App screens={screens} about={about} />);
}
