// The link the kit's own parts are made of. It is not part of what an app imports: an app
// writes Link, and Slice OS draws the bar.
import type { MouseEvent, ReactNode } from "react";
import { go } from "./index";

/**
 * A link that shows another of the app's screens without loading the page again. A link to
 * anywhere else is an ordinary link. The frame's bar and Link are both made of it.
 */
export function Anchor({
  to,
  className,
  current,
  children,
}: {
  to: string;
  className: string;
  /** True for the link to where the person already is. */
  current?: boolean;
  children?: ReactNode;
}) {
  const inside = to.startsWith("/") && !to.startsWith("//");
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    // A new tab, a new window or a download is the browser's to do.
    if (!inside || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(to);
  };
  return (
    <a className={className} href={to} aria-current={current ? "page" : undefined} onClick={follow}>
      {children}
    </a>
  );
}
