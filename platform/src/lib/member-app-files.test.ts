import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppView, Command } from "../membership/contracts";
import { MemberAppFiles, type MemberAppInfo } from "./member-about-view";

const shown = (
  files: MemberAppInfo["files"],
  given: { admin?: boolean; canEdit?: boolean } = {},
  save: (command: Command) => void = () => {},
) =>
  renderToStaticMarkup(
    createElement(MemberAppFiles, {
      told: { id: "sheets-example", canEdit: given.canEdit ?? false } as unknown as AppView,
      info: { guide: "", files } as MemberAppInfo,
      admin: given.admin ?? false,
      save,
      busy: false,
    }),
  );
/** The button's own action, found by rendering with a save that remembers what it was sent. */
const pressed = (files: MemberAppInfo["files"]) => {
  const sent: Command[] = [];
  const element = MemberAppFiles({
    told: { id: "sheets-example", canEdit: false } as unknown as AppView,
    info: { guide: "", files } as MemberAppInfo,
    admin: true,
    save: (command) => void sent.push(command),
    busy: false,
  });
  const find = (node: unknown): (() => void) | null => {
    if (!node || typeof node !== "object") return null;
    const { type, props } = node as { type?: unknown; props?: Record<string, unknown> };
    if (type === "button") return props!.onClick as () => void;
    const children = props?.children;
    for (const child of Array.isArray(children) ? children : [children]) {
      const found = find(child);
      if (found) return found;
    }
    return null;
  };
  find(element)!();
  return sent;
};

describe("what an app's page says about the files it opens", () => {
  it("draws nothing for an app that opens no files", () => {
    expect(shown(undefined, { admin: true })).toBe("");
    expect(shown({ opens: [], allowed: [] }, { admin: true })).toBe("");
  });

  it("says only the people who run it are offered it, until a Slice admin agrees", () => {
    const html = shown({ opens: ["csv", "xlsx"], allowed: [] });
    expect(html).toContain("<h3>Files</h3>");
    expect(html).toContain(
      "This app says it opens csv and xlsx files. Until a Slice admin agrees, only the people who run it are offered it in Files.",
    );
    // Someone who merely opens the app has nothing to press and is not told who can.
    expect(html).not.toContain("<button");
    expect(html).not.toContain("Only a Slice admin can change this.");
  });

  it("says so once a Slice admin has agreed to every kind it opens", () => {
    expect(shown({ opens: ["csv", "tsv", "xlsx"], allowed: ["csv", "tsv", "xlsx"] })).toContain(
      "Members who can open this app are offered it in Files for csv, tsv and xlsx files. It is given only a file a person chooses, and acts as that person.",
    );
  });

  it("names what nobody has agreed to yet when the app added a kind", () => {
    const html = shown({ opens: ["csv", "xlsx"], allowed: ["csv"] }, { admin: true });
    expect(html).toContain(
      "This app says it opens csv and xlsx files. Until a Slice admin agrees, only the people who run it are offered it in Files for xlsx files.",
    );
    expect(html).toContain("Let members open files with this app");
  });

  it("tells the people who run the app that only a Slice admin can change it", () => {
    const html = shown({ opens: ["csv"], allowed: [] }, { canEdit: true });
    expect(html).toContain("This app says it opens csv files.");
    expect(html).toContain("Only a Slice admin can change this.");
    expect(html).not.toContain("<button");
  });

  it("lets a Slice admin agree to the list they were shown, and take it back", () => {
    expect(shown({ opens: ["csv"], allowed: [] }, { admin: true })).toContain(
      "Let members open files with this app",
    );
    expect(pressed({ opens: ["csv", "xlsx"], allowed: [] })).toEqual([
      { type: "memberapp.files", id: "sheets-example", opens: ["csv", "xlsx"] },
    ]);
    expect(shown({ opens: ["csv"], allowed: ["csv"] }, { admin: true })).toContain(
      "Stop offering this app in Files",
    );
    expect(pressed({ opens: ["csv"], allowed: ["csv"] })).toEqual([
      { type: "memberapp.files", id: "sheets-example", opens: null },
    ]);
  });
});
