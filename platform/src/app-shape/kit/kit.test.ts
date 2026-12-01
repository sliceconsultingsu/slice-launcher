import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Badge, Button, Field, Link, Notice, Page, Row, Rows, Section } from "./index";
import { App, screenFor } from "./start";

const html = (node: ReactNode) => renderToStaticMarkup(node);

describe("the kit's components", () => {
  it("draws a screen with its title, and its parts on cards", () => {
    expect(
      html(
        createElement(
          Page,
          { title: "Tasks" },
          createElement(Section, { title: "Open" }, createElement("p", null, "None.")),
        ),
      ),
    ).toBe(
      '<main class="kit-page"><h1>Tasks</h1><section class="kit-section"><h2>Open</h2><p>None.</p></section></main>',
    );
    expect(html(createElement(Section, null, "x"))).toBe(
      '<section class="kit-section">x</section>',
    );
  });

  it("makes a button that does not submit a form unless it is told to", () => {
    expect(html(createElement(Button, null, "Save"))).toBe(
      '<button class="kit-button kit-button-primary" type="button">Save</button>',
    );
    expect(
      html(createElement(Button, { kind: "secondary", type: "submit", disabled: true }, "Add")),
    ).toBe(
      '<button class="kit-button kit-button-secondary" type="submit" disabled="">Add</button>',
    );
  });

  it("labels a field by wrapping it, with a note under it", () => {
    expect(
      html(
        createElement(Field, {
          label: "Title",
          note: "Up to 80 letters.",
          value: "A",
          onChange: () => {},
        }),
      ),
    ).toBe(
      '<label class="kit-field"><span>Title</span><input value="A"/><small>Up to 80 letters.</small></label>',
    );
  });

  it("says a notice to a screen reader, and an error at once", () => {
    expect(html(createElement(Notice, null, "Saved."))).toBe(
      '<p class="kit-notice kit-notice-note" role="status">Saved.</p>',
    );
    expect(html(createElement(Notice, { kind: "error" }, "Not saved."))).toContain('role="alert"');
  });

  it("shows where something stands, and facts in rows", () => {
    expect(html(createElement(Badge, { kind: "active" }, "live"))).toBe(
      '<span class="kit-badge kit-badge-active">live</span>',
    );
    expect(html(createElement(Rows, null, createElement(Row, { label: "Owner" }, "Ana")))).toBe(
      '<dl class="kit-rows"><div><dt>Owner</dt><dd>Ana</dd></div></dl>',
    );
  });

  it("links to a screen with a real address, so it also opens in a new tab", () => {
    expect(html(createElement(Link, { to: "/tasks" }, "Tasks"))).toBe(
      '<a class="kit-link" href="/tasks">Tasks</a>',
    );
  });
});

describe("showing the screen an address is", () => {
  const Home = () => createElement(Page, { title: "Home" });
  const Tasks = () => createElement(Page, { title: "Tasks" });
  const screens = { home: { default: Home }, tasks: { default: Tasks }, broken: {} };

  it("finds the first screen at /, every other at its name, and nothing anywhere else", () => {
    expect(screenFor("/", screens)).toBe(Home);
    expect(screenFor("/tasks", screens)).toBe(Tasks);
    expect(screenFor("/tasks/", screens)).toBe(Tasks);
    expect(screenFor("/nope", screens)).toBeNull();
    // A file in screens/ with nothing to show, and names every object has, are not screens.
    expect(screenFor("/broken", screens)).toBeNull();
    expect(screenFor("/constructor", screens)).toBeNull();
    expect(screenFor("/tasks/1", screens)).toBeNull();
  });

  it("shows the first screen where there is no address yet, and says so when there is no screen", () => {
    expect(html(createElement(App, { screens }))).toBe(
      '<main class="kit-page"><h1>Home</h1></main>',
    );
    expect(html(createElement(App, { screens: {} }))).toContain("There is no page here.");
  });
});
