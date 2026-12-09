import { describe, expect, it } from "vitest";
import { chips, day, usedLine, when } from "./files-model";
import type { FileKind } from "./rules";

const none: Record<FileKind, number> = {
  document: 0,
  sheet: 0,
  slides: 0,
  picture: 0,
  vector: 0,
  video: 0,
  sound: 0,
  pdf: 0,
  other: 0,
};

describe("the kinds a person can narrow to", () => {
  it("are All, then only the kinds that hold something, in the page's order", () => {
    expect(chips({ ...none, video: 1, document: 3, other: 2 })).toEqual([
      { id: "all", label: "All", count: 6 },
      { id: "document", label: "Documents", count: 3 },
      { id: "video", label: "Video", count: 1 },
      { id: "other", label: "Other", count: 2 },
    ]);
  });

  it("are only All 0 when there is nothing", () => {
    expect(chips(none)).toEqual([{ id: "all", label: "All", count: 0 }]);
  });
});

describe("how much a person is using", () => {
  it("is said against the allowance", () => {
    expect(usedLine(1.2 * 1024 ** 3, 5 * 1024 ** 3)).toBe("1.2 GB of 5.0 GB used");
    expect(usedLine(812 * 1024, 5 * 1024 ** 3)).toBe("812 KB of 5.0 GB used");
    expect(usedLine(0, 5 * 1024 ** 3)).toBe("0 KB of 5.0 GB used");
  });

  it("reads the same exactly at the allowance", () => {
    expect(usedLine(5 * 1024 ** 3, 5 * 1024 ** 3)).toBe("5.0 GB of 5.0 GB used");
  });
});

describe("when a file changed", () => {
  const now = new Date("2026-12-07T12:00:00.000Z");
  const ago = (ms: number) => when(new Date(now.getTime() - ms).toISOString(), now);
  const MINUTE = 60_000;

  it("is just now for under a minute, and for a time ahead of the clock", () => {
    expect(ago(0)).toBe("just now");
    expect(ago(59_000)).toBe("just now");
    expect(ago(-5 * MINUTE)).toBe("just now");
  });

  it("is in minutes, then hours, then yesterday", () => {
    expect(ago(MINUTE)).toBe("1 minute ago");
    expect(ago(12 * MINUTE)).toBe("12 minutes ago");
    expect(ago(60 * MINUTE)).toBe("1 hour ago");
    expect(ago(3 * 60 * MINUTE)).toBe("3 hours ago");
    expect(ago(30 * 60 * MINUTE)).toBe("yesterday");
  });

  it("is a date after that", () => {
    expect(when("2026-11-02T12:00:00.000Z", now)).toBe("Nov 2, 2026");
  });

  it("is said plainly for a time it cannot read", () => {
    expect(when("not a time", now)).toBe("");
  });
});

describe("a day still to come", () => {
  it("is written as a day long past is", () => {
    expect(day("2027-01-07T12:00:00.000Z")).toBe("Jan 7, 2027");
    expect(day("2026-11-02T12:00:00.000Z")).toBe(
      when("2026-11-02T12:00:00.000Z", new Date("2026-12-07T12:00:00.000Z")),
    );
    expect(day("not a time")).toBe("");
  });
});
