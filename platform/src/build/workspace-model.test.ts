import { describe, expect, it } from "vitest";
import {
  changedPaths,
  changeRequestFor,
  describeFile,
  isTextPath,
  orderFiles,
  pathFor,
  pathProblem,
  saveBody,
  shownFiles,
  sizeOf,
  starterPage,
  unsavedCount,
  type Pending,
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
  it("names the app and the guide, which says to read it first and publish a preview", () => {
    const message = changeRequestFor({ id: "kickoff-checklist", name: "Kickoff checklist" });
    expect(message).toContain('"Kickoff checklist" (app ID: kickoff-checklist)');
    expect(message).toContain("Read slice_app_guide first and follow it.");
    expect(message.trimEnd().endsWith("What I want changed:")).toBe(true);
  });
});

describe("files added and removed by hand", () => {
  const published: WorkspaceFile[] = [
    { path: "index.html", size: 300, text: true },
    { path: "app.js", size: 120, text: true },
    { path: "img/logo.png", size: 2048, text: false },
  ];
  const pending: Pending = {
    added: {
      "css/site.css": { text: "body{}", size: 6 },
      "app.js": { text: "2", size: 1 },
      "img/new.png": { base64: "iVBORw0KGgo=", size: 8 },
    },
    removed: ["img/logo.png"],
  };

  it("lists the version's files without those removed or replaced, then those added", () => {
    expect(
      shownFiles(published, pending).map((file) => [file.path, file.added, file.text]),
    ).toEqual([
      ["index.html", false, true],
      ["css/site.css", true, true],
      ["app.js", true, true],
      ["img/new.png", true, false],
    ]);
    expect(shownFiles(published, { added: {}, removed: [] })).toHaveLength(3);
  });

  it("counts every file with something unsaved once, and sends each where it belongs", () => {
    const texts = {
      "index.html": { saved: "<p>old</p>", now: "<p>new</p>" },
      // Typed in, then replaced by a file from the computer: only the file counts.
      "app.js": { saved: "1", now: "1.5" },
    };
    expect(unsavedCount(texts, pending)).toBe(5);
    expect(unsavedCount({}, { added: {}, removed: [] })).toBe(0);
    expect(saveBody(texts, pending)).toEqual({
      changes: [{ path: "index.html", text: "<p>new</p>" }],
      add: [
        { path: "css/site.css", text: "body{}" },
        { path: "app.js", text: "2" },
        { path: "img/new.png", base64: "iVBORw0KGgo=" },
      ],
      remove: ["img/logo.png"],
    });
  });

  it("says why a file cannot go where it was put, before anything is sent", () => {
    const taken = ["index.html", "app.js"];
    expect(pathProblem("about.html", taken)).toBeNull();
    expect(pathProblem("css/site.css", taken)).toBeNull();
    // The same name replaces the file there.
    expect(pathProblem("app.js", taken)).toBeNull();
    expect(pathProblem("", taken)).toContain("Give the file a name");
    expect(pathProblem("my page.html", taken)).toContain("letters, digits, dots");
    expect(pathProblem("../up.html", taken)).toContain("letters, digits, dots");
    expect(pathProblem(".env", taken)).toContain("letters, digits, dots");
    expect(pathProblem("api/data.json", taken)).toContain("kept for an app's server code");
    expect(pathProblem("worker.js", taken)).toContain("added by your AI");
    expect(pathProblem("run.exe", taken)).toContain("these kinds of file");
    expect(pathProblem("notes", taken)).toContain("these kinds of file");
    expect(pathProblem("App.js", taken)).toBe("It is already here as app.js.");
  });

  it("puts a file from the computer at its own name, or at its place inside a chosen folder", () => {
    expect(pathFor("site.css")).toBe("site.css");
    expect(pathFor("My Page.html")).toBe("My-Page.html");
    expect(pathFor("site.css", "my-app/css/site.css")).toBe("css/site.css");
    expect(pathFor("index.html", "my app/index.html")).toBe("index.html");
  });

  it("knows which files are text a person can write in", () => {
    expect(["index.html", "a.css", "a.js", "data.json", "pic.svg"].every(isTextPath)).toBe(true);
    expect(["pic.png", "font.woff2", "icon.ico"].some(isTextPath)).toBe(false);
  });

  it("starts a first screen that is a whole page with the app's name, safely", () => {
    const page = starterPage("Kickoff <b>checklist</b> & more");
    expect(page.startsWith("<!doctype html>")).toBe(true);
    expect(page).toContain("<title>Kickoff bchecklist/b  more</title>");
    expect(page).toContain("<h1>Kickoff bchecklist/b  more</h1>");
    expect(page).not.toContain("<b>");
  });
});
