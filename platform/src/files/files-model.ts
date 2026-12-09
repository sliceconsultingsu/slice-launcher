// What the Files page shows, worked out from what /api/files answered (docs/files.md). Nothing
// here asks the server or draws anything.
import { KINDS, showBytes, type FileKind } from "./rules";
import type { FileView } from "./service";

/** One page of a person's files, as GET /api/files answers it. */
export type Listing = {
  files: FileView[];
  counts: Record<FileKind, number>;
  used: number;
  allowance: number;
  next: string | null;
  admin: boolean;
  /**
   * The endings of the files this person has a member app for (docs/files.md, "Open with").
   * Empty while Open with is switched off, and for another member's files.
   */
  openWith?: string[];
  /** Which of the files listed an app already has (docs/files.md, "Open with"). */
  held?: string[];
};
export type Scope = "yours" | "shared" | "deleted";
export type Layout = "tiles" | "list";

/** The kinds a person can narrow to: All first, then only the kinds that hold something. */
export function chips(
  counts: Record<FileKind, number>,
): { id: FileKind | "all"; label: string; count: number }[] {
  const held = KINDS.filter((kind) => (counts[kind.id] ?? 0) > 0);
  const all = KINDS.reduce((sum, kind) => sum + (counts[kind.id] ?? 0), 0);
  return [
    { id: "all", label: "All", count: all },
    ...held.map((kind) => ({ id: kind.id, label: kind.many, count: counts[kind.id] })),
  ];
}

/** "1.2 GB of 5.0 GB used". */
export function usedLine(used: number, allowance: number): string {
  return `${showBytes(used)} of ${showBytes(allowance)} used`;
}

const MINUTE = 60_000;
const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"} ago`;

/** When something changed, as the page says it: "12 minutes ago", "yesterday", "Dec 7, 2026". */
export function when(iso: string, now: Date): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  const gone = now.getTime() - at;
  if (gone < MINUTE) return "just now";
  if (gone < 60 * MINUTE) return plural(Math.floor(gone / MINUTE), "minute");
  if (gone < 24 * 60 * MINUTE) return plural(Math.floor(gone / (60 * MINUTE)), "hour");
  if (gone < 48 * 60 * MINUTE) return "yesterday";
  return day(iso);
}

/** A day as the page writes it, past or still to come: "Dec 7, 2026". */
export function day(iso: string): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "";
  return new Date(at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
