"use client";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * A pop-up over the page, for something short a person looks at or changes without leaving where
 * they are. The browser's own dialog keeps focus inside it, closes it on Escape and hands focus
 * back to whatever opened it.
 */
export function AppDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="app-dialog"
      aria-labelledby="app-dialog-title"
      onClose={onClose}
      // The dialog element itself is only reachable as the dimmed area around the panel. A press
      // that began inside the panel, such as dragging to select text, must not close it.
      onPointerDown={(event) => {
        pressedOutside.current = event.target === dialog.current;
      }}
      onClick={(event) => {
        if (pressedOutside.current && event.target === dialog.current) dialog.current.close();
      }}
    >
      <div className="app-dialog-panel">
        <header className="app-dialog-head">
          <h2 id="app-dialog-title">{title}</h2>
          <button
            className="secondary-button"
            type="button"
            onClick={() => dialog.current?.close()}
          >
            Close
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
