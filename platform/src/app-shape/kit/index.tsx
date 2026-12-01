// @slice/kit: what every app in the shape imports from Slice OS, so no app writes it again. The
// components are Slice's look (docs/design-profile.md, as kit.css draws it); the hooks say who
// is signed in, keep something in this browser, and move between the app's screens. It is built
// into one file by scripts/build-kit.mjs and answered at every app's own address.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, MouseEvent, ReactNode } from "react";

export { start } from "./start";

/** A screen: its title, then what is on it. */
export function Page({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="kit-page">
      <h1>{title}</h1>
      {children}
    </main>
  );
}

/** One part of a screen, on a card, with a heading when it has one. */
export function Section({ title, children }: { title?: string; children?: ReactNode }) {
  return (
    <section className="kit-section">
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

/** A button: the main thing to do on a screen, or with kind "secondary" anything else. */
export function Button({
  kind = "primary",
  type = "button",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "secondary" }) {
  return <button className={`kit-button kit-button-${kind}`} type={type} {...rest} />;
}

/** A labelled place to type, with a note under it when there is something to say. */
export function Field({
  label,
  note,
  value,
  onChange,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & {
  label: string;
  note?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="kit-field">
      <span>{label}</span>
      <input value={value} onChange={(event) => onChange(event.target.value)} {...rest} />
      {note && <small>{note}</small>}
    </label>
  );
}

/** Something the person should read: a note, or with kind "error" what went wrong. */
export function Notice({
  kind = "note",
  children,
}: {
  kind?: "note" | "error";
  children?: ReactNode;
}) {
  return (
    <p className={`kit-notice kit-notice-${kind}`} role={kind === "error" ? "alert" : "status"}>
      {children}
    </p>
  );
}

/** A word that says where something stands. The word carries the meaning, never the color alone. */
export function Badge({
  kind = "neutral",
  children,
}: {
  kind?: "neutral" | "active" | "pending";
  children?: ReactNode;
}) {
  return <span className={`kit-badge kit-badge-${kind}`}>{children}</span>;
}

/** Facts in rows: a label on the left and its value on the right. */
export function Rows({ children }: { children?: ReactNode }) {
  return <dl className="kit-rows">{children}</dl>;
}
export function Row({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const MOVED = "slice:moved";
/** Shows another of the app's screens, by its address, without loading the page again. */
export function go(address: string) {
  window.history.pushState(null, "", address);
  window.dispatchEvent(new Event(MOVED));
}
const watch = (changed: () => void) => {
  window.addEventListener("popstate", changed);
  window.addEventListener(MOVED, changed);
  return () => {
    window.removeEventListener("popstate", changed);
    window.removeEventListener(MOVED, changed);
  };
};
/** The address of the screen being shown, such as "/" or "/tasks". */
export function useScreen(): string {
  return useSyncExternalStore(
    watch,
    () => window.location.pathname,
    () => "/",
  );
}

/** A link to another of the app's screens. A link to anywhere else is an ordinary link. */
export function Link({ to, children }: { to: string; children?: ReactNode }) {
  const inside = to.startsWith("/") && !to.startsWith("//");
  const follow = (event: MouseEvent<HTMLAnchorElement>) => {
    // A new tab, a new window or a download is the browser's to do.
    if (!inside || event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(to);
  };
  return (
    <a className="kit-link" href={to} onClick={follow}>
      {children}
    </a>
  );
}

/** Who is using the app, as Slice OS knows them. It never includes an email address. */
export type Me = { id: string; name: string; manager: boolean; powers: string[] };
let asked: Promise<Me | null> | undefined;
const whoIsHere = () =>
  (asked ??= fetch("/__slice/me")
    .then((response) => (response.ok ? (response.json() as Promise<Me>) : null))
    .catch(() => null));
/** The signed-in person, or null until Slice OS has answered (and if it cannot). */
export function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let showing = true;
    void whoIsHere().then((answer) => {
      if (showing) setMe(answer);
    });
    return () => {
      showing = false;
    };
  }, []);
  return me;
}

/**
 * Something kept in this browser, under a name: it is there after a reload, and nowhere else.
 * Nobody else sees it and it is not on the person's other devices. An app's address is its own,
 * so two apps never read each other's.
 */
export function useStored<T>(name: string, start: T): [T, (next: T) => void] {
  const key = `slice:${name}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const kept = window.localStorage.getItem(key);
      return kept === null ? start : (JSON.parse(kept) as T);
    } catch {
      // Storage switched off, or something there this app did not write.
      return start;
    }
  });
  const keep = (next: T) => {
    setValue(next);
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // It is still shown; it is only not kept.
    }
  };
  return [value, keep];
}
