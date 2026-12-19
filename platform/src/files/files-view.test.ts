import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FilesView, SendingView, UploadButton, type FilesViewProps } from "./files-view";
import type { Sending } from "./upload";
import type { Listing } from "./files-model";
import type { FileView } from "./service";

const now = new Date("2026-12-07T12:00:00.000Z");
// Made-up people and files.
const file = (id: string, over: Partial<FileView> = {}): FileView => ({
  id,
  name: `${id}.txt`,
  kind: "document",
  bytes: 4.2 * 1024 ** 2,
  version: 1,
  role: "owner",
  owner: { id: "ana", name: "Ana Reyes" },
  changedAt: "2026-12-07T11:48:00.000Z",
  changedBy: { id: "ana", name: "Ana Reyes" },
  madeBy: null,
  deletedAt: null,
  thumb: false,
  draw: "text",
  ...over,
});
const listing = (files: FileView[], over: Partial<Listing> = {}): Listing => ({
  files,
  counts: {
    document: files.filter((item) => item.kind === "document").length,
    sheet: 0,
    slides: 0,
    picture: files.filter((item) => item.kind === "picture").length,
    vector: 0,
    video: 0,
    sound: 0,
    pdf: 0,
    other: 0,
  },
  used: 1.2 * 1024 ** 3,
  allowance: 5 * 1024 ** 3,
  next: null,
  admin: false,
  ...over,
});
const render = (over: Partial<FilesViewProps> = {}) =>
  renderToStaticMarkup(
    createElement(FilesView, {
      listing: listing([file("notes"), file("photo", { kind: "picture", thumb: true })]),
      scope: "yours",
      kind: "all",
      search: "",
      layout: "tiles",
      busy: false,
      error: null,
      now,
      onScope: () => {},
      onKind: () => {},
      onSearch: () => {},
      onLayout: () => {},
      onMore: () => {},
      ...over,
    }),
  );

describe("the Files page", () => {
  it("offers three places, with the open one marked", () => {
    const html = render({ scope: "shared" });
    expect(html).toContain('<nav class="account-tabs" aria-label="Which files to show">');
    expect(html).toMatch(/<button type="button">Yours<\/button>/);
    expect(html).toMatch(/<button type="button" aria-current="page">Shared with you<\/button>/);
    expect(html).toMatch(/<button type="button">Deleted<\/button>/);
  });

  it("offers a chip for each kind that holds something, with its count, and All", () => {
    const html = render({ kind: "picture" });
    expect(html).toContain('role="group" aria-label="Narrow to a kind"');
    expect(html).toMatch(/aria-pressed="false">All <span class="files-chip-count">2<\/span>/);
    expect(html).toMatch(/aria-pressed="false">Documents <span class="files-chip-count">1<\/span>/);
    expect(html).toMatch(/aria-pressed="true">Pictures <span class="files-chip-count">1<\/span>/);
    expect(html).not.toContain(">Video");
  });

  it("has a search box labelled Search files", () => {
    expect(render()).toMatch(
      /<label class="search-label"><span class="sr-only">Search files<\/span><input type="search"/,
    );
  });

  it("shows each file as a tile: its name, its icon or small picture, its size and when it changed", () => {
    const html = render();
    expect(html).toContain('<ul class="files-grid">');
    expect(html).toContain("notes.txt");
    expect(html).toContain("photo.txt");
    expect(html).toContain('<img src="/api/files/photo/thumb" alt=""');
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).toContain("4.2 MB · 12 minutes ago");
    expect(html).not.toContain("<table");
  });

  it("shows the same files as a list", () => {
    const html = render({ layout: "list" });
    expect(html).toContain("<table");
    for (const heading of ["Name", "Kind", "Size", "Changed", "Owner"])
      expect(html).toContain(`<th scope="col">${heading}</th>`);
    expect(html).toContain('<th scope="row">');
    expect(html).toContain("notes.txt");
    expect(html).toContain(">Document<");
    expect(html).toContain(">Picture<");
    expect(html).toContain(">You<");
    expect(html).not.toContain('class="files-grid"');
  });

  it("lets the person choose tiles or a list, with the one in use marked", () => {
    const html = render({ layout: "list" });
    expect(html).toMatch(/aria-pressed="false"[^>]*>Tiles<\/button>/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>List<\/button>/);
  });

  it("names the owner of a file shared with the person", () => {
    const shared = file("plan", { role: "editor", owner: { id: "ana", name: "Ana Reyes" } });
    expect(render({ scope: "shared", listing: listing([shared]) })).toContain(
      "Shared by Ana Reyes",
    );
    expect(render()).not.toContain("Shared by");
    expect(render({ scope: "shared", layout: "list", listing: listing([shared]) })).toContain(
      ">Ana Reyes<",
    );
  });

  it("says why there is nothing, in each place and for a search", () => {
    const empty = listing([]);
    expect(render({ listing: empty })).toContain(
      "Nothing here yet. Upload a file, or drop one anywhere on this page.",
    );
    expect(render({ listing: empty, scope: "shared" })).toContain(
      "Nobody has shared a file with you yet.",
    );
    expect(render({ listing: empty, scope: "deleted" })).toContain(
      "Nothing is waiting to be removed.",
    );
    expect(render({ listing: empty, search: "budget" })).toContain("No files match.");
    expect(render({ listing: empty, kind: "video" })).toContain("No files match.");
  });

  it("does not claim there are no matches when the search can continue", () => {
    const html = render({ search: "équipe", listing: listing([], { next: "x,a" }) });
    expect(html).toContain("Choose Show more to keep searching.");
    expect(html).not.toContain("No files match.");
  });

  it("offers more only when there is more", () => {
    expect(render()).not.toContain("Show more");
    expect(render({ listing: listing([file("a")], { next: "x,a" }) })).toContain(
      ">Show more</button>",
    );
  });

  it("says how much the person is using at the foot", () => {
    expect(render()).toContain('<p class="files-used">1.2 GB of 5.0 GB used</p>');
  });

  it("shows only that Files is switched off, when it is", () => {
    const html = render({ listing: null, error: "Files are switched off." });
    expect(html).toContain("Files are switched off.");
    expect(html).not.toContain("account-tabs");
    expect(html).not.toContain("Search files");
    expect(html).not.toContain("files-used");
  });

  it("says when it is waiting, and what went wrong", () => {
    expect(render({ listing: null })).toContain('<p role="status">Loading your files…</p>');
    const html = render({ error: "Files could not be reached. Please try again." });
    expect(html).toContain(
      '<p class="notice error-notice" role="alert">Files could not be reached. Please try again.</p>',
    );
    expect(html).toContain("notes.txt");
  });
});

describe("a Slice admin looking at one member's files", () => {
  const viewing = { name: "Ana Reyes", onBack: () => {} };
  const theirs = listing([file("plan", { role: "viewer" })]);

  it("says whose files they are and that only their owner changes them", () => {
    const html = render({ viewing, listing: theirs });
    expect(html).toMatch(/<h2[^>]*>Ana Reyes’s files<\/h2>/);
    expect(html).toContain("You can open and download them. Only Ana Reyes can change them.");
    expect(html).toMatch(
      /<button type="button" class="secondary-button">Back to your files<\/button>/,
    );
  });

  it("offers no places to switch between, no upload, and no Shared by", () => {
    const html = render({
      viewing,
      listing: theirs,
      actions: createElement("button", { type: "button" }, "Upload"),
    });
    expect(html).not.toContain("Which files to show");
    expect(html).not.toContain("Upload");
    expect(html).not.toContain("Shared by");
    expect(html).toContain("plan.txt");
  });

  it("says when they have no files in use", () => {
    expect(render({ viewing, listing: listing([]) })).toContain("Ana Reyes has no files in use.");
  });
});

describe("uploading from the page", () => {
  const sending = (items: Sending[]) =>
    renderToStaticMarkup(
      createElement(SendingView, {
        sending: items,
        onCopy: () => {},
        onNewer: () => {},
        onDismiss: () => {},
        onStop: () => {},
      }),
    );

  it("has an Upload button", () => {
    expect(render({ actions: createElement(UploadButton, { onPick: () => {} }) })).toMatch(
      /<button type="button" class="primary-button">Upload<\/button>/,
    );
  });

  it("shows each file being sent, with how much has gone", () => {
    const html = sending([
      { name: "clip.mp4", bytes: Math.round(4.2 * 1024 ** 2), sent: 812 * 1024, state: "sending" },
      { name: "notes.txt", bytes: 10, sent: 0, state: "sending" },
    ]);
    expect(html).toContain('<ul class="files-sending" aria-label="Uploads">');
    expect(html).toContain("clip.mp4");
    expect(html).toContain("812 KB of 4.2 MB");
    expect(html).toContain('<progress max="4404019" value="831488" aria-hidden="true"></progress>');
    expect(html).toContain("notes.txt");
  });

  it("offers to stop each file while it is being sent", () => {
    const html = sending([
      { name: "clip.mp4", bytes: 100, sent: 10, state: "sending" },
      { name: "notes.txt", bytes: 10, sent: 10, state: "done" },
    ]);
    expect(html).toContain(
      '<button type="button" class="text-button">Stop<span class="sr-only"> sending clip.mp4</span></button>',
    );
    expect(html.match(/>Stop</g)).toHaveLength(1);
  });

  it("shows the server's sentence for one that failed", () => {
    const html = sending([
      {
        name: "big.mov",
        bytes: 10,
        sent: 0,
        state: "failed",
        error: "That would take you over your 5 GB. Delete something first, and empty Deleted.",
      },
    ]);
    expect(html).toContain("That would take you over your 5 GB.");
    expect(html).toContain(">Dismiss</button>");
  });

  it("offers a copy or the newer version when someone saved first", () => {
    const html = sending([
      { name: "deck.pptx", bytes: 10, sent: 10, state: "saved-over", upload: "up1" },
    ]);
    expect(html).toContain("Someone saved a newer version while you were working.");
    expect(html).toContain(">Keep mine as a copy</button>");
    expect(html).toContain(">Open the newer one</button>");
  });

  it("draws nothing when nothing is being sent", () => {
    expect(sending([])).toBe("");
  });
});

describe("renaming on the page", () => {
  it("puts the field in place of the name, on a tile and in a row", () => {
    const rename = (item: FileView) =>
      item.id === "notes" ? createElement("form", { className: "files-rename" }) : null;
    const tiles = render({ rename });
    expect(tiles).toContain('<form class="files-rename"></form>');
    expect(tiles).not.toContain('title="notes.txt">notes.txt</p>');
    expect(tiles).toContain("photo.txt");
    expect(render({ rename, layout: "list" })).toContain('<form class="files-rename"></form>');
  });
});
