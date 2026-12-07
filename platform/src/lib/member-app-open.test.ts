import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppView, Command } from "../membership/contracts";
import { MemberAppOpen, type MemberAppInfo } from "./member-about-view";

const shown = (
  open: MemberAppInfo["open"],
  given: { admin?: boolean; canEdit?: boolean } = {},
  save: (command: Command) => void = () => {},
) =>
  renderToStaticMarkup(
    createElement(MemberAppOpen, {
      told: { id: "notes", canEdit: given.canEdit ?? false } as unknown as AppView,
      info: { guide: "", open } as MemberAppInfo,
      admin: given.admin ?? false,
      save,
      busy: false,
    }),
  );

describe("what an app's page says about people outside Slice", () => {
  it("tells someone who merely opens the app that only members can, with nothing to press", () => {
    const html = shown({ allowed: false, on: true });
    expect(html).toContain("Open pages");
    expect(html).toContain("Only members can open this app. Nobody outside Slice can.");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("Only a Slice admin can change this.");
  });

  it("tells everyone when people outside Slice can open its pages", () => {
    const html = shown({ allowed: true, on: true });
    expect(html).toContain(
      "People outside Slice can open this app&#x27;s pages under /open/ without signing in. Whatever they send there is kept by this app.",
    );
    expect(html).not.toContain("switched off for all of Slice OS");
  });

  it("says so when an app was opened while open pages are off for all of Slice OS", () => {
    expect(shown({ allowed: true, on: false })).toContain(
      "Open pages are switched off for all of Slice OS just now.",
    );
    // Nothing to explain for an app nobody opened.
    expect(shown({ allowed: false, on: false })).not.toContain("switched off for all of Slice OS");
  });

  it("tells the people who run the app that only a Slice admin can change it", () => {
    const html = shown({ allowed: false, on: true }, { canEdit: true });
    expect(html).toContain("Only a Slice admin can change this.");
    expect(html).not.toContain("<button");
  });

  it("gives a Slice admin the button, worded for what it will do", () => {
    expect(shown({ allowed: false, on: true }, { admin: true })).toContain(
      "Open this app&#x27;s /open/ pages to anyone",
    );
    expect(shown({ allowed: true, on: true }, { admin: true })).toContain(
      "Close this app to people outside Slice",
    );
  });

  it("shows nothing for a skill, which has no pages", () => {
    expect(shown(undefined, { admin: true })).toBe("");
  });
});
