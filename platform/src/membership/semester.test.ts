import { describe, expect, it } from "vitest";
import {
  assignedRole,
  nextSemester,
  positionLine,
  semesterOf,
  semesterOrder,
  sortPositions,
} from "./semester";

const day = (date: string) => new Date(`${date}T12:00:00Z`);

describe("semesters", () => {
  it("names the semester a day falls in", () => {
    expect(semesterOf(day("2026-01-01"))).toBe("Spring 2026");
    expect(semesterOf(day("2026-05-31"))).toBe("Spring 2026");
    expect(semesterOf(day("2026-06-01"))).toBe("Summer 2026");
    expect(semesterOf(day("2026-08-14"))).toBe("Summer 2026");
    expect(semesterOf(day("2026-08-15"))).toBe("Fall 2026");
    expect(semesterOf(day("2026-12-31"))).toBe("Fall 2026");
  });

  it("orders semesters in time and steps from Fall to Spring to Fall", () => {
    const some = ["Fall 2026", "Spring 2027", "Summer 2026", "Spring 2026"];
    expect([...some].sort((a, b) => semesterOrder(a) - semesterOrder(b))).toEqual([
      "Spring 2026",
      "Summer 2026",
      "Fall 2026",
      "Spring 2027",
    ]);
    expect(semesterOrder("next year")).toBe(0);
    expect(nextSemester("Fall 2026")).toBe("Spring 2027");
    expect(nextSemester("Spring 2027")).toBe("Fall 2027");
    expect(nextSemester("Summer 2027")).toBe("Fall 2027");
  });
});

describe("a position in words", () => {
  it("leads with the office on the board and council, and is just the position otherwise", () => {
    expect(positionLine({ position: "board", office: "VP of Finance" })).toBe(
      "VP of Finance, Executive Board",
    );
    expect(positionLine({ position: "council", office: "" })).toBe("Executive Council");
    expect(positionLine({ position: "junior-pm", office: "left over" })).toBe(
      "Junior Project Manager",
    );
  });

  it("lists the newest semester first, and the board before a consultant", () => {
    expect(
      sortPositions([
        { semester: "Fall 2026", position: "consultant", office: "" },
        { semester: "Spring 2027", position: "pm", office: "" },
        { semester: "Fall 2026", position: "council", office: "DEI Chair" },
      ]).map((held) => `${held.semester} ${held.position}`),
    ).toEqual(["Spring 2027 pm", "Fall 2026 council", "Fall 2026 consultant"]);
  });

  it("says what a person was assigned for one semester, or nothing", () => {
    const held = [
      { semester: "Fall 2026", position: "consultant" as const, office: "" },
      { semester: "Fall 2026", position: "council" as const, office: "DEI Chair" },
      { semester: "Spring 2026", position: "consultant" as const, office: "" },
    ];
    expect(assignedRole(held, "Fall 2026")).toBe("DEI Chair, Executive Council; Consultant");
    expect(assignedRole(held, "Spring 2027")).toBe("");
    expect(assignedRole(undefined, "Fall 2026")).toBe("");
  });
});
