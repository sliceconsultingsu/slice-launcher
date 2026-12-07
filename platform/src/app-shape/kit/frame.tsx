// The frame every app is shown in, so no app writes its own bar: the app's sections down the
// side (along the bottom on a phone), and at the app's own address its name and the way to its
// page on Slice OS and, for the people who run it, to Manage: its analytics and who it is
// shared with, which Slice OS supplies for every app. Under Slice OS's own bar, which already
// says the app's name and holds its settings, the frame draws the sections and nothing else.
import type { ReactNode } from "react";
import { Icon } from "./icons";
import { Anchor } from "./anchor";
import { useMe, useScreen, type Me } from "./index";
import type { AppAbout, BarSection } from "./names";

/** True when the app is being shown inside another page, which is Slice OS's view of it. */
const underSliceOS = () => typeof window !== "undefined" && window.self !== window.top;

/** The screen an address shows, by name: "/" is "home", "/tasks" is "tasks". */
export const screenAt = (address: string) =>
  address === "/" ? "home" : address.replace(/^\/|\/$/g, "");
const addressOf = (screen: string) => (screen === "home" ? "/" : `/${screen}`);

/** The sections a person's bar holds: one for the people who run the app is left out of everyone else's. */
export const sectionsFor = (sections: readonly BarSection[], manager: boolean) =>
  sections.filter((section) => !section.managers || manager);

/**
 * The links to Slice OS at the foot of the bar, once the app knows who is signed in. Manage is
 * Slice OS's own screen, so the app only links to it; the first link is the one a phone shows.
 */
export function linksFor(me: Me | null): { label: string; short: string; href: string }[] {
  if (!me?.slice || !me.app) return [];
  const view = `${me.slice}/build/${me.app.id}`;
  const about = {
    label: "About this app",
    short: "Details",
    href: `${me.slice}/about/${me.app.id}`,
  };
  const open = { label: "Open in Slice OS", short: "Open", href: view };
  return me.manager
    ? [{ label: "Manage this app", short: "Manage", href: `${view}?open=manage` }, about, open]
    : [about, open];
}

export function Frame({ about, children }: { about: AppAbout; children?: ReactNode }) {
  const at = screenAt(useScreen());
  const me = useMe();
  const alone = !underSliceOS();
  const sections = sectionsFor(about.sections, me?.manager ?? false);
  const barred = sections.length > 1;
  // One screen under Slice OS's bar needs no bar of its own.
  if (!alone && !barred) return <div className="kit-frame kit-frame-bare">{children}</div>;
  const links = linksFor(me);
  return (
    <div className={barred ? "kit-frame kit-frame-barred" : "kit-frame"}>
      <aside className="kit-bar">
        {alone && (
          <div className="kit-bar-head">
            {about.icon && <img src={about.icon} alt="" />}
            <span>{about.name}</span>
            {links[0] && (
              <a className="kit-bar-about" href={links[0].href}>
                {links[0].short}
              </a>
            )}
          </div>
        )}
        {barred && (
          <nav aria-label={about.name}>
            <ul className="kit-bar-list">
              {sections.map((section) => (
                <li key={section.screen}>
                  <Anchor
                    className="kit-bar-link"
                    to={addressOf(section.screen)}
                    current={section.screen === at}
                  >
                    <Icon name={section.icon} />
                    <span>{section.label}</span>
                  </Anchor>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {alone && links.length > 0 && (
          <ul className="kit-bar-foot">
            {links.map((link) => (
              <li key={link.label}>
                <a className="kit-bar-link" href={link.href}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <div className="kit-frame-main">{children}</div>
    </div>
  );
}
