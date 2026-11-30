import { describe, expect, it } from "vitest";
import {
  changedPaths,
  changeRequestFor,
  describeFile,
  orderFiles,
  sizeOf,
  type WorkspaceFile,
} from "./workspace-model";

describe("what a file is, for someone who has never read code", () => {
  it("names the first screen, other screens, looks, behavior and server code", () => {
    expect(describeFile("index.html")).toBe("The first screen");
    expect(describeFile("docs/index.html")).toBe("A screen");
    expect(describeFile("css/site.CSS")).toBe("Colors, sizes and spacing");
    expect(describeFile("app.js")).toBe("What happens when you click or type");
    expect(describeFile("worker.js")).toBe("Saves and shares what people enter");
    expect(describeFile("img/logo.png")).toBe("A picture");
    expect(describeFile("LICENSE")).toBe("A file");
  });
});

describe("the order files are listed in", () => {
  const file = (path: string, text = true): WorkspaceFile => ({ path, size: 1, text });
  it("puts the first screen first, then screens, looks and behavior, and pictures last", () => {
    const listed = orderFiles([
      file("img/b.png", false),
      file("notes.txt"),
      file("app.js"),
      file("style.css"),
      file("about.html"),
      file("img/a.png", false),
      file("index.html"),
    ]);
    expect(listed.map((item) => item.path)).toEqual([
      "index.html",
      "about.html",
      "style.css",
      "app.js",
      "notes.txt",
      "img/a.png",
      "img/b.png",
    ]);
  });
});

describe("what a person has changed", () => {
  it("is every open file whose text differs from what was published", () => {
    expect(
      changedPaths({
        "b.js": { saved: "1", now: "2" },
        "a.html": { saved: "", now: " " },
        "c.css": { saved: "same", now: "same" },
      }),
    ).toEqual(["a.html", "b.js"]);
    expect(changedPaths({})).toEqual([]);
  });
});

describe("a file's size in words", () => {
  it("uses bytes, then KB, then MB", () => {
    expect(sizeOf(1)).toBe("1 byte");
    expect(sizeOf(840)).toBe("840 bytes");
    expect(sizeOf(12_300)).toBe("12 KB");
    expect(sizeOf(1_500_000)).toBe("1.4 MB");
  });
});

describe("the message that asks an AI for a bigger change", () => {
  it("names the app and tells the AI to read it first and publish a preview", () => {
    const message = changeRequestFor({ id: "kickoff-checklist", name: "Kickoff checklist" });
    expect(message).toContain('"Kickoff checklist" (app ID: kickoff-checklist)');
    expect(message).toContain("Call slice_app_files first");
    expect(message).toContain('"preview": true');
    expect(message.trimEnd().endsWith("What I want changed:")).toBe(true);
  });
});
