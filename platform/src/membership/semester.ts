import { OFFICE_POSITIONS, POSITIONS, SEMESTER } from "./contracts";
import type { Position } from "./contracts";

const TERMS = ["Spring", "Summer", "Fall"];

/**
 * The semester a day falls in, by Syracuse's calendar in round dates: Spring until the end of
 * May, Summer until the middle of August, Fall after that.
 */
export function semesterOf(day: Date): string {
  const month = day.getUTCMonth() + 1;
  const term =
    month <= 5 ? "Spring" : month < 8 || (month === 8 && day.getUTCDate() < 15) ? "Summer" : "Fall";
  return `${term} ${day.getUTCFullYear()}`;
}
/** Where a semester falls in time, for sorting; 0 for anything that is not a semester. */
export function semesterOrder(semester: string): number {
  if (!SEMESTER.test(semester)) return 0;
  const [term, year] = semester.split(" ");
  return Number(year) * 3 + TERMS.indexOf(term);
}
/** The semester after this one that the firm works in: Spring follows Fall, Fall follows Spring. */
export function nextSemester(semester: string): string {
  const [term, year] = semester.split(" ");
  return term === "Fall" ? `Spring ${Number(year) + 1}` : `Fall ${year}`;
}
export const positionName = (id: Position["position"]) =>
  POSITIONS.find((item) => item.id === id)?.name ?? id;
/** A position in words: "VP of Finance, Executive Board", or "Consultant". */
export function positionLine(held: Pick<Position, "position" | "office">): string {
  const name = positionName(held.position);
  return held.office && OFFICE_POSITIONS.includes(held.position) ? `${held.office}, ${name}` : name;
}
/** Positions in the order they are listed: newest semester first, then board before consultant. */
export function sortPositions<T extends Position>(positions: T[]): T[] {
  const rank = (id: Position["position"]) => POSITIONS.findIndex((item) => item.id === id);
  return [...positions].sort(
    (a, b) =>
      semesterOrder(b.semester) - semesterOrder(a.semester) || rank(a.position) - rank(b.position),
  );
}
/** A person's role for one semester as Slice assigned it, or "" when it assigned none. */
export function assignedRole(positions: readonly Position[] | undefined, semester: string): string {
  return sortPositions((positions ?? []).filter((held) => held.semester === semester))
    .map(positionLine)
    .join("; ");
}
