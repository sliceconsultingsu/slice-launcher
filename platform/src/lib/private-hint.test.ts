import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PRIVATE_NOTE, PrivateBadge, PrivateHint } from "@slice/ui";
import { NOTE_WIDTH, noteOffset } from "./private-hint-behavior";

describe("the word Private", () => {
  it("carries a note that Slice's admins can open the app, read out after the word", () => {
    const html = renderToStaticMarkup(createElement(PrivateHint, { className: "status-badge" }));
    expect(html).toBe(
      '<span class="private-hint status-badge" tabindex="0">Private<span class="private-hint-note"><span class="sr-only">. </span>Slice admins can still see and open this app.</span></span>',
    );
    expect(PRIVATE_NOTE).toBe("Slice admins can still see and open this app.");
  });

  it("can be reached by keyboard as a pill too", () => {
    const html = renderToStaticMarkup(createElement(PrivateBadge));
    expect(html).toContain('<span class="private-hint inline-flex');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain(PRIVATE_NOTE);
  });
});

describe("where the note starts, measured from the word", () => {
  it("is under the word when there is room", () => {
    expect(noteOffset(100, 8, 1272)).toBe(0);
  });

  it("slides left when the note would run past the right edge", () => {
    // A phone 390px wide: the note may reach 382, so it starts at 162.
    expect(noteOffset(171, 8, 382)).toBe(162 - 171);
    expect(noteOffset(171, 8, 382) + 171 + NOTE_WIDTH).toBeLessThanOrEqual(382);
  });

  it("slides right when the word starts before the space does", () => {
    expect(noteOffset(4, 8, 1272)).toBe(4);
  });

  it("stays inside a card narrower than the window", () => {
    // The word near the right of a card that spans 93 to 423.
    const offset = noteOffset(330, 93, 423);
    expect(330 + offset).toBe(423 - NOTE_WIDTH);
    expect(330 + offset).toBeGreaterThanOrEqual(93);
  });

  it("starts at the near edge when the space is narrower than the note", () => {
    expect(noteOffset(60, 8, 200)).toBe(8 - 60);
  });
});
