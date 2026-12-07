// The frame every app is shown in, so no app writes its own bar: the app's sections down the
// side (along the bottom on a phone), and at the app's own address its name and the way to its
// page on Slice OS. Under Slice OS's own bar, which already says the app's name and holds its
// settings, the frame draws the sections and nothing else.
import type { ReactNode } from "react";
import { Icon } from "./icons";
import { Anchor } from "./anchor";
import { useMe, useScreen } from "./index";
import type { AppAbout } from "./names";

/** True when the app is being shown inside another page, which is Slice OS's view of it. */
const underSliceOS = () => typeof window !== "undefined" && window.self !== window.top;

/** The screen an address shows, by name: "/" is "home", "/tasks" is "tasks". */
export const screenAt = (address: string) =>
  address === "/" ? "home" : address.replace(/^\/|\/$/g, "");
const addressOf = (screen: string) => (screen === "home" ? "/" : `/${screen}`);

export function Frame({ about, children }: { about: AppAbout; children?: ReactNode }) {
  const at = screenAt(useScreen());
  const me = useMe();
  const alone = !underSliceOS();
  const barred = about.sections.length > 1;
  // One screen under Slice OS's bar needs no bar of its own.
  if (!alone && !barred) return <div className="kit-frame kit-frame-bare">{children}</div>;
  const page = me?.slice && me.app ? `${me.slice}/about/${me.app.id}` : null;
  const view = me?.slice && me.app ? `${me.slice}/build/${me.app.id}` : null;
  return (
    <div className={barred ? "kit-frame kit-frame-barred" : "kit-frame"}>
      <aside className="kit-bar">
        {alone && (
          <div className="kit-bar-head">
            {about.icon && <img src={about.icon} alt="" />}
            <span>{about.name}</span>
            {page && (
              <a className="kit-bar-about" href={page}>
                Details
              </a>
            )}
          </div>
        )}
        {barred && (
          <nav aria-label={about.name}>
            <ul className="kit-bar-list">
              {about.sections.map((section) => (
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
        {alone && page && view && (
          <ul className="kit-bar-foot">
            <li>
              <a className="kit-bar-link" href={page}>
                {me?.manager ? "About and settings" : "About this app"}
              </a>
            </li>
            <li>
              <a className="kit-bar-link" href={view}>
                Open in Slice OS
              </a>
            </li>
          </ul>
        )}
      </aside>
      <div className="kit-frame-main">{children}</div>
    </div>
  );
}
