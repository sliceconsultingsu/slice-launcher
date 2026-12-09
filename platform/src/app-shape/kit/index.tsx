// @slice/kit: what every app in the shape imports from Slice OS, so no app writes it again. The
// components are Slice's look (docs/design-profile.md, as kit.css draws it); the hooks say who
// is signed in, keep something in this browser, and move between the app's screens. It is built
// into one file by scripts/build-kit.mjs and answered at every app's own address.
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  TextareaHTMLAttributes,
} from "react";

import { Anchor } from "./anchor";
import { whoIsHere, type Me } from "./me";
import { onOpenPage, underOpen } from "./where";

export { start } from "./start";
export { startOpen } from "./open";
export type { Me } from "./me";
export { Profile, usePerson } from "./profile";
export type { Job, PersonProfile } from "./profile";
export { track } from "./count";
export { useData } from "./data";
export type { Data, Entry } from "./data";
export { useFile } from "./file";
export type { FileHandle, OpenFile, Saved } from "./file";
export type { AppAbout, BarSection, IconName } from "./names";

/**
 * A screen: its title, then what is on it. `actions` are the buttons beside the title. `fill`
 * lets a screen that is a tool (a board, a table, an editor) use the whole width of the window.
 */
export function Page({
  title,
  actions,
  fill,
  children,
}: {
  title: string;
  actions?: ReactNode;
  fill?: boolean;
  children?: ReactNode;
}) {
  return (
    <main className={fill ? "kit-page kit-page-fill" : "kit-page"}>
      {actions ? (
        <div className="kit-page-head">
          <h1>{title}</h1>
          <div className="kit-page-actions">{actions}</div>
        </div>
      ) : (
        <h1>{title}</h1>
      )}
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

/** A labelled place to type more than a line. */
export function TextArea({
  label,
  note,
  value,
  onChange,
  rows = 4,
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "onChange" | "value"> & {
  label: string;
  note?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="kit-field">
      <span>{label}</span>
      <textarea
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        {...rest}
      />
      {note && <small>{note}</small>}
    </label>
  );
}

/** A labelled menu: one choice from a list. An option is its own label unless it gives one. */
export function Select({
  label,
  note,
  value,
  onChange,
  options,
}: {
  label: string;
  note?: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly (string | { value: string; label: string })[];
}) {
  return (
    <label className="kit-field">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => {
          const each = typeof option === "string" ? { value: option, label: option } : option;
          return (
            <option key={each.value} value={each.value}>
              {each.label}
            </option>
          );
        })}
      </select>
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

/** The first letters of a person's first and last names, for a circle with no picture. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const first = [...words[0]][0];
  const last = words.length > 1 ? [...words[words.length - 1]][0] : "";
  return (first + last).toUpperCase();
}
/** Which of six tints a person's circle has. It comes from their name, as on Slice OS. */
function tintOf(name: string): number {
  let hash = 0;
  for (const character of name.trim().toLowerCase())
    hash = (hash * 31 + character.codePointAt(0)!) % 65521;
  return hash % 6;
}
/**
 * A person as a circle: their picture, or their initials on a tint of their own. It is a
 * picture only, so write the person's name beside it.
 */
export function Person({
  name,
  picture,
  size = 40,
}: {
  name: string;
  picture?: string | null;
  size?: number;
}) {
  return (
    <span
      className={picture ? "kit-person" : `kit-person kit-tint-${tintOf(name)}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden="true"
    >
      {picture ? <img src={picture} alt="" /> : initials(name)}
    </span>
  );
}

/** A choice between a few views of one screen, such as "Open" and "Done". */
export function Tabs({
  label,
  tabs,
  value,
  onChange,
}: {
  /** What is being chosen, for someone who cannot see the row. */
  label: string;
  tabs: readonly { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="kit-tabs" role="group" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-pressed={tab.id === value}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/** Where there is nothing yet: what would be here, and under it what to do about it. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="kit-empty">
      <p className="kit-empty-title">{title}</p>
      {children}
    </div>
  );
}

/**
 * A pop-up over the screen, for adding or changing one thing. It is shown while `open` is true;
 * `onClose` is told when the person closes it, by its button, the Escape key or a click outside.
 */
export function Dialog({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children?: ReactNode;
}) {
  const heading = useId();
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={box}
      className="kit-dialog"
      aria-labelledby={heading}
      onClose={onClose}
      onClick={(event) => {
        // A click on the dimmed page around the pop-up lands on the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="kit-dialog-head">
        <h2 id={heading}>{title}</h2>
        <button className="kit-round" type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
            <path
              d="M5 5l10 10M15 5 5 15"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      {children}
    </dialog>
  );
}

const MOVED = "slice:moved";
/** Shows another of the app's screens, by its address, without loading the page again. */
export function go(address: string) {
  // The open page holds the open screens only, so anywhere else in the app is another page.
  if (onOpenPage() && !underOpen(address)) {
    window.location.assign(address);
    return;
  }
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
    // Where there is no browser there is no address yet.
    () => (typeof window === "undefined" ? "/" : window.location.pathname),
  );
}

/** A link to another of the app's screens. A link to anywhere else is an ordinary link. */
export function Link({ to, children }: { to: string; children?: ReactNode }) {
  return (
    <Anchor className="kit-link" to={to}>
      {children}
    </Anchor>
  );
}

/**
 * The signed-in person, or null until Slice OS has answered (and if it cannot). On a screen open
 * to people outside Slice it stays null: nobody is identified there.
 */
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
