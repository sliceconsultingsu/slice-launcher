import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MakeAnAppCard } from "./make-an-app";

describe("the Make an app card", () => {
  it("sends the person to the plus button, where the message for their AI is", () => {
    const on = renderToStaticMarkup(createElement(MakeAnAppCard, { show: true }));
    expect(on).toContain("Make an app");
    expect(on).toContain("plus button");
    expect(on).toContain('<a href="/">the Slice OS home page</a>');
    // One message per app, given with that app: not a second, general one here.
    expect(on).not.toContain("textarea");
    expect(on).not.toContain("Message for your AI");
  });

  it("is not shown while member apps are off", () => {
    expect(renderToStaticMarkup(createElement(MakeAnAppCard, { show: false }))).toBe("");
  });
});
