import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readMe } from "./me";
import { PlaceLinksView } from "./place-links";

const icons = { organization: "o", platform: "p" };
const render = (props: Partial<Parameters<typeof PlaceLinksView>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(PlaceLinksView, { places: ["organization"], here: "apps", icons, ...props }),
  );

describe("the side bar's links to Organization and Platform", () => {
  it("links only the pages the person is shown", () => {
    const html = render();
    expect(html).toContain('<a class="site-nav-link" href="/organization">oOrganization</a>');
    expect(html).not.toContain("/platform");
  });

  it("links both for someone who runs Slice OS, and marks the page being shown", () => {
    const html = render({ places: ["organization", "platform"], here: "platform" });
    expect(html).toContain('<a class="site-nav-link" href="/organization">oOrganization</a>');
    expect(html).toContain(
      '<a class="site-nav-link" href="/platform" aria-current="page">pPlatform</a>',
    );
  });

  it("draws nothing, heading included, until there is a page to link", () => {
    expect(render({ places: [], label: "Slice Consulting" })).toBe("");
    expect(render({ label: "Slice Consulting" })).toContain(
      '<p class="site-nav-label">Slice Consulting</p>',
    );
  });
});

describe("what the side bar is told about the signed-in person", () => {
  it("reads their name, picture, permissions and apps", () => {
    const apps = [{ id: "example", canOpen: true }];
    expect(
      readMe({
        me: { name: "Riley Example", photo: "/p.png" },
        permissions: ["members.read"],
        apps,
        appHost: "apps.example",
      }),
    ).toEqual({
      name: "Riley Example",
      photo: "/p.png",
      permissions: ["members.read"],
      apps,
      appHost: "apps.example",
      files: false,
    });
  });

  it("says Files is on only when it was told exactly that", () => {
    const told = (files: unknown) => readMe({ me: { name: "Riley Example" }, files })?.files;
    expect(told(true)).toBe(true);
    expect(told("true")).toBe(false);
    expect(told(1)).toBe(false);
    expect(told(undefined)).toBe(false);
  });

  it("is nothing for someone signed out or not enrolled yet", () => {
    expect(readMe({ needsEnrollment: true })).toBeNull();
    expect(readMe({ error: "Sign in." })).toBeNull();
    expect(readMe(null)).toBeNull();
  });

  it("treats anything unexpected as no permissions and no apps", () => {
    expect(readMe({ me: { name: 4 }, permissions: "all", apps: "every", appHost: 7 })).toEqual({
      name: "",
      photo: undefined,
      permissions: [],
      apps: [],
      appHost: null,
      files: false,
    });
    expect(readMe({ me: {}, permissions: ["members.read", 7] })?.permissions).toEqual([
      "members.read",
    ]);
  });
});
