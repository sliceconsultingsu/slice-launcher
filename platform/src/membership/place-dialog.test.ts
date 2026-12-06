import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Place } from "./board";
import type { View } from "./contracts";
import { PlaceDialog } from "./place-dialog";

const fall = "Fall 2026";
const firm: View["firm"] = {
  semester: fall,
  positions: [
    { semester: fall, position: "consultant", office: "", memberId: "ana", name: "Ana Ruiz" },
  ],
  projects: [
    {
      id: "p-north",
      client: "Northwind Bakery",
      semester: fall,
      team: [
        { memberId: "pat", name: "Pat Lee", role: "pm" },
        { memberId: "ana", name: "Ana Ruiz", role: "junior-pm" },
      ],
    },
    { id: "p-tail", client: "Tailspin Toys", semester: fall, team: [] },
    { id: "p-old", client: "Contoso Clinic", semester: "Spring 2026", team: [] },
  ],
};
const render = (from: Place | null, to: Place | null) =>
  renderToStaticMarkup(
    createElement(PlaceDialog, {
      firm,
      semester: fall,
      person: { id: "ana", name: "Ana Ruiz" },
      from,
      to,
      onPlace: () => {},
      onClose: () => {},
    }),
  );

describe("the pop-up that places a person", () => {
  it("offers every position and this semester's teams, and nothing else until one is chosen", () => {
    const html = render(null, null);
    expect(html).toContain("Place Ana Ruiz</h2>");
    expect(html).toContain('<optgroup label="Positions">');
    expect(html).toContain('<option value="position:council">Executive Council</option>');
    expect(html).toContain('<optgroup label="Client teams">');
    expect(html).toContain('<option value="project:p-tail">Tailspin Toys</option>');
    expect(html).not.toContain("Contoso Clinic");
    expect(html).not.toContain('name="office"');
    expect(html).not.toContain('name="role"');
    expect(html).not.toContain('name="following"');
    expect(html).not.toContain('name="keep"');
    expect(html).toContain("They keep anything else they hold.");
  });

  it("asks for the office of someone dropped on the board or the council", () => {
    const html = render(null, { kind: "position", id: "board" });
    expect(html).toContain('<option value="position:board" selected="">Executive Board</option>');
    expect(html).toContain('name="office"');
    expect(html).toContain("Also for Spring 2027");
    // Straight from the list of people there is nowhere to move from.
    expect(html).not.toContain('name="keep"');
  });

  it("has no office for the other positions", () => {
    const html = render(null, { kind: "position", id: "pm" });
    expect(html).not.toContain('name="office"');
    expect(html).toContain("Also for Spring 2027");
  });

  it("moves someone picked up from a position unless they are to keep it", () => {
    const html = render({ kind: "position", id: "consultant" }, { kind: "position", id: "pm" });
    expect(html).toContain("Keep them under Consultant too");
    expect(html).toContain("Unless you keep it, this moves them from Consultant.");
    // Onto a team they keep the position either way, so there is nothing to ask.
    const team = render({ kind: "position", id: "consultant" }, { kind: "project", id: "p-tail" });
    expect(team).not.toContain('name="keep"');
    expect(team).toContain("They keep anything else they hold.");
  });

  it("offers a team's newcomer as its manager when it has none, else what they were", () => {
    const fresh = render(null, { kind: "project", id: "p-tail" });
    expect(fresh).toContain('<option value="pm" selected="">Project manager</option>');
    expect(fresh).not.toContain("Also for");
    const moved = render({ kind: "project", id: "p-north" }, { kind: "project", id: "p-tail" });
    expect(moved).toContain(
      '<option value="junior-pm" selected="">Junior project manager</option>',
    );
    expect(moved).toContain("Keep them on the Northwind Bakery team too");
  });
});
