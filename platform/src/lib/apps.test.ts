import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppCard, AppIcon } from "@slice/ui";
import { getAppUrl, getAboutUrl } from "./apps";

const entry = {
  id: "example",
  name: "Example Database",
  description: "Browse approved example records",
};

describe("app links", () => {
  it("use the platform origin, shared app route and app page route", () => {
    expect(getAppUrl(entry)).toBe("/apps/example");
    expect(getAboutUrl(entry)).toBe("/about/example");
  });
  it.each(["../account", "https://external.test", "example/other", "", "constructor?"])(
    "rejects invalid ID %s",
    (id) => {
      expect(() => getAppUrl({ id })).toThrow("Invalid application ID");
      expect(() => getAboutUrl({ id })).toThrow("Invalid application ID");
    },
  );
});

const card = {
  name: entry.name,
  description: entry.description,
  icon: "/app-icons/example.svg?v=0123456789ab",
};

describe("AppCard", () => {
  it("shows the icon, name and description, with the name as the one link to the app", () => {
    const html = renderToStaticMarkup(createElement(AppCard, { ...card, href: "/apps/example" }));
    expect(html).toContain('src="/app-icons/example.svg?v=0123456789ab"');
    expect(html).toMatch(/<img[^>]*alt=""/);
    expect(html).toContain("Browse approved example records");
    expect(html).toMatch(
      /<h3[^>]*><a [^>]*href="\/apps\/example"[^>]*>Example Database<\/a><\/h3>/,
    );
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("stretches that link over the whole card and shows focus around the card", () => {
    const html = renderToStaticMarkup(createElement(AppCard, { ...card, href: "/apps/example" }));
    expect(html).toContain("after:absolute after:inset-0");
    expect(html).toContain("focus-visible:after:outline-2");
  });

  it("puts what it is given for the three dots in the card", () => {
    const html = renderToStaticMarkup(
      createElement(AppCard, {
        ...card,
        href: "/apps/example",
        menu: createElement("button", { type: "button" }, "More"),
      }),
    );
    expect(html).toContain('<button type="button">More</button>');
  });

  it("shows Coming soon and no link when an app cannot be opened", () => {
    const html = renderToStaticMarkup(createElement(AppCard, { ...card, href: null }));
    expect(html).not.toContain("<a ");
    expect(html).toContain("Coming soon");
    expect(html).toContain("Example Database</h3>");
    expect(html).not.toContain("hover:bg-");
  });

  it("says where an app that still opens stands, for the people who run it", () => {
    const html = renderToStaticMarkup(
      createElement(AppCard, { ...card, href: "/build/p-7k2m9q", standingLabel: "Not built yet" }),
    );
    expect(html).toContain('href="/build/p-7k2m9q"');
    expect(html).toContain(">Not built yet</span>");
    expect(html).not.toContain("Coming soon");
    const plain = renderToStaticMarkup(createElement(AppCard, { ...card, href: "/apps/example" }));
    expect(plain).not.toContain("rounded-full border border-(--line) bg-(--selected)");
  });

  it("says an app is private only when told it is", () => {
    const open = renderToStaticMarkup(createElement(AppCard, { ...card, href: "/apps/example" }));
    expect(open).not.toContain("Private");
    const html = renderToStaticMarkup(
      createElement(AppCard, { ...card, href: "/apps/example", isPrivate: true }),
    );
    expect(html).toContain("Private");
    // The label can be reached by keyboard, and carries its note.
    expect(html).toContain('<span class="private-hint inline-flex');
    expect(html).toContain(
      '<span class="private-hint-note"><span class="sr-only">. </span>Slice admins can still see and open this app.</span>',
    );
  });

  it("labels work-in-progress apps without changing where the card goes", () => {
    const plain = renderToStaticMarkup(createElement(AppCard, { ...card, href: "/apps/example" }));
    expect(plain).not.toContain("Work in progress");
    const html = renderToStaticMarkup(
      createElement(AppCard, { ...card, href: "/apps/example", workInProgress: true }),
    );
    expect(html).toContain("Work in progress");
    expect(html).toMatch(/href="\/apps\/example"[^>]*>Example Database</);
  });

  it("escapes app text instead of rendering it as markup", () => {
    const html = renderToStaticMarkup(
      createElement(AppCard, { ...card, name: "<script>x</script>", href: null }),
    );
    expect(html).not.toContain("<script>");
  });
});

describe("AppIcon", () => {
  it("renders a decorative image at the requested size, never inline SVG", () => {
    const html = renderToStaticMarkup(createElement(AppIcon, { src: card.icon, size: 20 }));
    expect(html).toMatch(/^<img[^>]*width="20"[^>]*height="20"/);
    expect(html).not.toContain("<svg");
  });
});
