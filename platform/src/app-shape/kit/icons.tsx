// The pictures a section of the bar can have: one line drawing each, in the ink of the text
// beside it. They say nothing on their own; the section's label does.
import type { IconName } from "./names";

const PATHS: Readonly<Record<IconName | "dot", string>> = {
  home: "M3.5 9.2 10 3.5l6.5 5.7V16a.5.5 0 0 1-.5.5h-3.5V12h-5v4.5H4a.5.5 0 0 1-.5-.5V9.2Z",
  people:
    "M7.5 9.5a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5ZM2.5 16c0-2.5 2.2-4 5-4s5 1.5 5 4M13.5 9a2.25 2.25 0 1 0 0-4.5M14.5 12.2c1.8.4 3 1.7 3 3.8",
  person: "M10 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM4 16.5c0-2.8 2.7-4.5 6-4.5s6 1.7 6 4.5",
  list: "M7 5h9.5M7 10h9.5M7 15h9.5M3.5 5h.01M3.5 10h.01M3.5 15h.01",
  chart: "M3.5 16.5h13M6 13.5v-3M10 13.5v-7M14 13.5v-5",
  calendar:
    "M4 5.5h12a.5.5 0 0 1 .5.5v10a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5V6a.5.5 0 0 1 .5-.5ZM3.5 9h13M7 3.5v3M13 3.5v3",
  search: "M9 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11ZM13 13l3.5 3.5",
  settings:
    "M4 6h7M15 6h1M4 14h1M9 14h7M13 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM7 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  star: "m10 3.2 2.1 4.3 4.7.7-3.4 3.3.8 4.7L10 14l-4.2 2.2.8-4.7-3.4-3.3 4.7-.7L10 3.2Z",
  folder:
    "M3.5 6a.5.5 0 0 1 .5-.5h3.6l1.6 1.8H16a.5.5 0 0 1 .5.5v7.2a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5V6Z",
  chat: "M4 4.5h12a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-.5.5H9l-3.5 3v-3H4a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5Z",
  check: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM7 10.2l2 2 4-4.4",
  clock: "M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM10 6.5V10l2.5 1.5",
  document:
    "M5.5 3.5h6l3 3V16a.5.5 0 0 1-.5.5H5.5A.5.5 0 0 1 5 16V4a.5.5 0 0 1 .5-.5ZM11.5 3.5v3h3M7.5 10h5M7.5 13h5",
  grid: "M4 4h4.5v4.5H4zM11.5 4H16v4.5h-4.5zM4 11.5h4.5V16H4zM11.5 11.5H16V16h-4.5z",
  map: "M10 17s5-4.4 5-8.3a5 5 0 0 0-10 0C5 12.6 10 17 10 17ZM10 10.5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6Z",
  book: "M4 4.5h4.5A1.5 1.5 0 0 1 10 6v10a1.5 1.5 0 0 0-1.5-1.5H4v-10ZM16 4.5h-4.5A1.5 1.5 0 0 0 10 6v10a1.5 1.5 0 0 1 1.5-1.5H16v-10Z",
  briefcase:
    "M3.5 7h13a.5.5 0 0 1 .5.5v8a.5.5 0 0 1-.5.5h-13a.5.5 0 0 1-.5-.5v-8a.5.5 0 0 1 .5-.5ZM7.5 7V5a.5.5 0 0 1 .5-.5h4a.5.5 0 0 1 .5.5v2M3 11h14",
  dot: "M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
};

/** A section's picture, or a plain dot for a section that names none. */
export function Icon({ name }: { name?: IconName }) {
  const known = name !== undefined && Object.hasOwn(PATHS, name);
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[known ? name : "dot"]} />
    </svg>
  );
}
