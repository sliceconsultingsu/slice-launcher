// A line icon for each kind of file, drawn like the side bar's icons, for a file with no small
// picture of itself.
import type { FileKind } from "./rules";

const SHAPES: Record<FileKind, string> = {
  document: "M7 3.5h7l4 4v13H7zM14 3.5v4h4M10 12h5M10 15.5h5",
  sheet: "M4.5 5.5h15v13h-15zM4.5 10h15M4.5 14.5h15M10 5.5v13",
  slides: "M3.5 5.5h17v11h-17zM12 16.5v3M9 19.5h6",
  picture: "M4 5.5h16v13H4zM4 15.5l4.5-4.5 4 4 2.5-2.5 5 5M15.5 9.5h.01",
  vector: "M5 19l3.5-11L19 4.5 15.5 15zM8.5 8l7.5 7.5M4 20l3-3",
  video: "M3.5 6.5h12v11h-12zM15.5 10.5l5-3v9l-5-3",
  sound:
    "M9 17.5V6l10-2v11.5M9 17.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 15.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  pdf: "M7 3.5h7l4 4v13H7zM14 3.5v4h4M9.5 16h6",
  other: "M7 3.5h7l4 4v13H7zM14 3.5v4h4",
};

export function KindIcon({ kind, size = 24 }: { kind: FileKind; size?: number }) {
  return (
    <svg
      className="files-kind-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={SHAPES[kind]} />
    </svg>
  );
}
