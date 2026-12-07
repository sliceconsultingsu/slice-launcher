import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AddProjectDialog } from "./add-project-dialog";

describe("the pop-up that adds a client project", () => {
  it("asks for the client, offers earlier clients by name, and says what a project is", () => {
    const html = renderToStaticMarkup(
      createElement(AddProjectDialog, {
        semester: "Fall 2026",
        offered: ["Contoso Clinic"],
        onAdd: () => {},
        onClose: () => {},
      }),
    );
    expect(html).toContain("Add a client project</h2>");
    expect(html).toContain('name="client"');
    expect(html).toContain('required=""');
    expect(html).toContain('<option value="Contoso Clinic"></option>');
    expect(html).toContain("A project is one client&#x27;s work for Fall 2026.");
    expect(html).toContain(">Add project</button>");
  });
});
