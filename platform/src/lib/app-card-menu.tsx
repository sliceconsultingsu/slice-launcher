"use client";
import { useEffect, useRef, useState } from "react";

export interface AppCardMenuItem {
  /** One or two words, such as "Details". The app's name is added for screen readers. */
  label: string;
  onSelect: () => void;
}

/**
 * The three dots on an app card: a button that shows a short list of things to do with the app.
 * Hidden until the card is hovered or holds keyboard focus; always shown where there is no hover.
 * It lives here, not in @slice/ui, because it keeps state and that package has none.
 */
export function AppCardMenu({ name, items }: { name: string; items: AppCardMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  return (
    <div
      ref={root}
      className="card-menu"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
      // Some browsers do not focus a button on click, so a missing next target closes nothing.
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !root.current?.contains(event.relatedTarget))
          setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={`More for ${name}`}
        onClick={() => setOpen((was) => !was)}
        className="card-menu-button"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.75" />
          <circle cx="12" cy="12" r="1.75" />
          <circle cx="19" cy="12" r="1.75" />
        </svg>
      </button>
      {open && (
        <ul className="card-menu-list">
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  // A pop-up that opens next hands focus back to the dots when it closes.
                  button.current?.focus();
                  item.onSelect();
                }}
              >
                {item.label}
                <span className="sr-only"> for {name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
