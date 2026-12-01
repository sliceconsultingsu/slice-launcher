"use client";
// What the word Private needs a script for (`PrivateHint` in @slice/ui): keeping its note inside
// the window, and putting it away on Escape. Showing the note is done by the styles alone, so it
// still appears where this has not loaded. One set of listeners serves every Private on the page,
// and puts away the note of an owner's icon on a card (`OwnerChips`) the same way.
import { useEffect } from "react";

/** The note's greatest width in px; `.private-hint-note` in globals.css has the same. */
export const NOTE_WIDTH = 220;
/** How close to the window's edge the note may come, in px. */
const EDGE = 8;
/** How close to the edge of its card the note may come, in px. */
const CARD_EDGE = 16;

/**
 * How far from the word's left edge the note starts, in px, so that it lies between `min` and
 * `max` across the page. It starts under the word when there is room, and slides left when there
 * is not. Where the space is narrower than the note, it starts at `min`.
 */
export function noteOffset(wordLeft: number, min: number, max: number): number {
  const furthest = Math.max(min, max - NOTE_WIDTH);
  return Math.round(Math.min(Math.max(wordLeft, min), furthest) - wordLeft);
}

/** Everything whose note is shown on hover or focus: the word Private, and an owner's icon. */
const HINTS = ".private-hint, .owner-hint";
const hintAt = (target: EventTarget | null) =>
  target instanceof Element ? target.closest<HTMLElement>(HINTS) : null;

export function PrivateHintBehavior() {
  useEffect(() => {
    const place = (event: Event) => {
      const hint = hintAt(event.target);
      // An owner's note is placed by the styles alone: it opens upward, inside its card.
      if (!hint?.matches(".private-hint")) return;
      const word = hint.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const card = hint.closest(".app-card")?.getBoundingClientRect();
      const min = Math.max(EDGE, card ? card.left + CARD_EDGE : EDGE);
      const max = Math.min(width - EDGE, card ? card.right - CARD_EDGE : width);
      hint.style.setProperty("--note-left", `${noteOffset(word.left, min, max)}px`);
    };
    const reset = (event: MouseEvent | FocusEvent) => {
      const hint = hintAt(event.target);
      // Moving between the word and its note is not leaving it.
      if (!hint || (event.relatedTarget instanceof Node && hint.contains(event.relatedTarget)))
        return;
      delete hint.dataset.closed;
    };
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const hint =
        hintAt(document.activeElement) ??
        document.querySelector<HTMLElement>(".private-hint:hover, .owner-hint:hover");
      if (!hint || hint.dataset.closed !== undefined) return;
      // The note is put away first; a second Escape reaches whatever is behind it, such as a
      // pop-up.
      event.preventDefault();
      event.stopPropagation();
      hint.dataset.closed = "";
    };
    document.addEventListener("mouseover", place);
    document.addEventListener("focusin", place);
    document.addEventListener("mouseout", reset);
    document.addEventListener("focusout", reset);
    document.addEventListener("keydown", dismiss, true);
    return () => {
      document.removeEventListener("mouseover", place);
      document.removeEventListener("focusin", place);
      document.removeEventListener("mouseout", reset);
      document.removeEventListener("focusout", reset);
      document.removeEventListener("keydown", dismiss, true);
    };
  }, []);
  return null;
}
