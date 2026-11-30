import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MakeAnAppCard } from "./make-an-app";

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
