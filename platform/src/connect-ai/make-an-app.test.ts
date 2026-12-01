import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MakeAnAppCard, UseASkillCard } from "./make-an-app";

describe("how to build with your AI, on the Build with AI page", () => {
  it("sends the person to the plus button, where the message for their AI is", () => {
    const on = renderToStaticMarkup(createElement(MakeAnAppCard, { show: true }));
    expect(on).toContain('<h2 id="make-an-app">2. Build with your AI</h2>');
    expect(on).toContain("plus button");
    expect(on).toContain("Paste that message into your AI");
    expect(on).toContain('<a href="/">the Slice OS home page</a>');
    // One message per app, given with that app: not a second, general one here.
    expect(on).not.toContain("textarea");
    expect(on).not.toContain("Message for your AI");
  });

  it("is not shown while member apps are off", () => {
    expect(renderToStaticMarkup(createElement(MakeAnAppCard, { show: false }))).toBe("");
  });
});

describe("how to use a skill, on the Build with AI page", () => {
  it("says to open it, add it, and name it when asking", () => {
    const on = renderToStaticMarkup(createElement(UseASkillCard, { show: true }));
    expect(on).toContain('<h2 id="use-a-skill">3. Use a skill</h2>');
    expect(on).toContain("under <strong>Skills</strong>");
    // Skills are a section inside the tabs, not a tab.
    expect(on).not.toContain("</strong> tab");
    expect(on).toContain("<strong>Add to your AI</strong>");
    expect(on).toContain("Your AI cannot read a skill until you do.");
    expect(on).toContain("name the skill");
    // Who wrote it, said plainly: nobody at Slice has checked it.
    expect(on).toContain("written by a member");
  });

  it("is not shown while member apps are off", () => {
    expect(renderToStaticMarkup(createElement(UseASkillCard, { show: false }))).toBe("");
  });
});

describe("the plus button, as the Build with AI page describes it", () => {
  it("offers an app or a skill", () => {
    const on = renderToStaticMarkup(createElement(MakeAnAppCard, { show: true }));
    expect(on).toContain("choose <strong>New app</strong> or <strong>New skill</strong>");
  });
});
