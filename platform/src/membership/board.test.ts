import { describe, expect, it } from "vitest";
import {
  changeRole,
  isEarlier,
  needsOffice,
  peopleFor,
  place,
  placeForKey,
  placeKey,
  placementLine,
  placeName,
  placesOf,
  roleOffered,
  takeOff,
  type Outcome,
  type Place,
} from "./board";
import { commandSchema, type View } from "./contracts";

const fall = "Fall 2026";
const spring = "Spring 2027";
const firm: View["firm"] = {
  semester: fall,
  positions: [
    { semester: fall, position: "board", office: "President", memberId: "pat", name: "Pat Lee" },
    { semester: fall, position: "consultant", office: "", memberId: "pat", name: "Pat Lee" },
    { semester: fall, position: "consultant", office: "", memberId: "ana", name: "Ana Ruiz" },
    {
      semester: spring,
      position: "council",
      office: "Recruitment Chair",
      memberId: "ana",
      name: "Ana Ruiz",
    },
    { semester: "Spring 2026", position: "pm", office: "", memberId: "ana", name: "Ana Ruiz" },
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
    {
      id: "p-old",
      client: "Contoso Clinic",
      semester: "Spring 2026",
      team: [{ memberId: "ana", name: "Ana Ruiz", role: "consultant" }],
    },
  ],
};
const position = (id: "board" | "council" | "pm" | "junior-pm" | "consultant"): Place => ({
  kind: "position",
  id,
});
const project = (id: string): Place => ({ kind: "project", id });
const done = (outcome: Outcome) => {
  if (!outcome.ok) throw new Error(`No change: ${outcome.why}`);
  // Everything the board sends has to be something the server accepts.
  for (const command of [...outcome.commands, ...outcome.undo]) commandSchema.parse(command);
  return outcome;
};
const refused = (outcome: Outcome) => {
  if (outcome.ok) throw new Error("A change was worked out.");
  return outcome.why;
};

describe("places on the board", () => {
  it("names a position or a client, and finds one again from its key", () => {
    expect(placeName(firm, position("council"))).toBe("Executive Council");
    expect(placeName(firm, project("p-tail"))).toBe("Tailspin Toys");
    expect(placeForKey(firm, fall, placeKey(position("pm")))).toEqual(position("pm"));
    expect(placeForKey(firm, fall, "project:p-north")).toEqual(project("p-north"));
    // Another semester's project is not somewhere to put a person this semester.
    expect(placeForKey(firm, fall, "project:p-old")).toBeNull();
    expect(placeForKey(firm, fall, "position:nothing")).toBeNull();
  });

  it("knows which positions carry an office and what a newcomer to a team is offered as", () => {
    expect(needsOffice(position("board"))).toBe(true);
    expect(needsOffice(position("council"))).toBe(true);
    expect(needsOffice(position("consultant"))).toBe(false);
    expect(needsOffice(project("p-north"))).toBe(false);
    expect(roleOffered(firm.projects[0])).toBe("consultant");
    expect(roleOffered(firm.projects[1])).toBe("pm");
  });

  it("lists where a person is for a semester, positions first", () => {
    expect(placesOf(firm, fall, "pat")).toEqual([
      position("board"),
      position("consultant"),
      project("p-north"),
    ]);
    expect(placementLine(firm, fall, "pat")).toBe(
      "Executive Board · Consultant · Northwind Bakery",
    );
    expect(placementLine(firm, spring, "pat")).toBe("");
  });

  it("splits people into those with nothing yet this semester and those with something", () => {
    const members = [{ id: "pat" }, { id: "ana" }, { id: "new" }];
    expect(peopleFor(firm, fall, members)).toEqual({
      unplaced: [{ id: "new" }],
      placed: [{ id: "pat" }, { id: "ana" }],
    });
    expect(peopleFor(firm, spring, members).unplaced).toEqual([{ id: "pat" }, { id: "new" }]);
  });

  it("treats only semesters before this one as earlier", () => {
    expect(isEarlier("Spring 2026", fall)).toBe(true);
    expect(isEarlier(fall, fall)).toBe(false);
    expect(isEarlier(spring, fall)).toBe(false);
  });
});

describe("putting a person on a position", () => {
  it("adds someone from the list of people and keeps what they hold", () => {
    const change = done(
      place(firm, fall, { memberId: "new", name: "Dana Kim", from: null, to: position("pm") }),
    );
    expect(change.commands).toEqual([
      { type: "position.assign", memberId: "new", position: "pm", office: "", semesters: [fall] },
    ]);
    expect(change.undo).toEqual([
      { type: "position.remove", memberId: "new", position: "pm", semester: fall },
    ]);
    expect(change.said).toBe("Dana Kim added to Project Manager.");
  });

  it("moves someone picked up from another position, adding before taking away", () => {
    const change = done(
      place(firm, fall, {
        memberId: "ana",
        name: "Ana Ruiz",
        from: position("consultant"),
        to: position("council"),
        office: " Recruitment Chair ",
      }),
    );
    expect(change.commands).toEqual([
      {
        type: "position.assign",
        memberId: "ana",
        position: "council",
        office: "Recruitment Chair",
        semesters: [fall],
      },
      { type: "position.remove", memberId: "ana", position: "consultant", semester: fall },
    ]);
    // Undoing gives the old position back first, then takes the new one away.
    expect(change.undo).toEqual([
      {
        type: "position.assign",
        memberId: "ana",
        position: "consultant",
        office: "",
        semesters: [fall],
      },
      { type: "position.remove", memberId: "ana", position: "council", semester: fall },
    ]);
    expect(change.said).toBe(
      "Ana Ruiz moved from Consultant to Executive Council as Recruitment Chair.",
    );
  });

  it("keeps the old position too when asked to, and keeps a team either way", () => {
    const kept = done(
      place(firm, fall, {
        memberId: "ana",
        name: "Ana Ruiz",
        from: position("consultant"),
        to: position("pm"),
        keep: true,
      }),
    );
    expect(kept.commands).toHaveLength(1);
    expect(kept.said).toBe("Ana Ruiz added to Project Manager.");
    // A team is not a position: picked up from a team, a person still keeps the team.
    const fromTeam = done(
      place(firm, fall, {
        memberId: "ana",
        name: "Ana Ruiz",
        from: project("p-north"),
        to: position("pm"),
      }),
    );
    expect(fromTeam.commands).toHaveLength(1);
  });

  it("gives the semester after too, and undoing puts back the office held there before", () => {
    const change = done(
      place(firm, fall, {
        memberId: "ana",
        name: "Ana Ruiz",
        from: null,
        to: position("council"),
        office: "Treasurer",
        alsoNext: true,
      }),
    );
    expect(change.commands).toEqual([
      {
        type: "position.assign",
        memberId: "ana",
        position: "council",
        office: "Treasurer",
        semesters: [fall, spring],
      },
    ]);
    expect(change.undo).toEqual([
      {
        type: "position.assign",
        memberId: "ana",
        position: "council",
        office: "Recruitment Chair",
        semesters: [spring],
      },
      { type: "position.remove", memberId: "ana", position: "council", semester: fall },
    ]);
    expect(change.said).toBe(
      "Ana Ruiz added to Executive Council as Treasurer, for Fall 2026 and Spring 2027.",
    );
    // Someone who did not hold it next semester loses it there again on undo.
    const fresh = done(
      place(firm, fall, {
        memberId: "new",
        name: "Dana Kim",
        from: null,
        to: position("pm"),
        alsoNext: true,
      }),
    );
    expect(fresh.undo).toEqual([
      { type: "position.remove", memberId: "new", position: "pm", semester: spring },
      { type: "position.remove", memberId: "new", position: "pm", semester: fall },
    ]);
  });

  it("gives no office to a position that has none", () => {
    const change = done(
      place(firm, fall, {
        memberId: "new",
        name: "Dana Kim",
        from: null,
        to: position("consultant"),
        office: "VP of Nothing",
      }),
    );
    expect(change.commands[0]).toMatchObject({ office: "" });
  });

  it("makes no change for someone who is already there", () => {
    expect(
      refused(
        place(firm, fall, {
          memberId: "pat",
          name: "Pat Lee",
          from: null,
          to: position("consultant"),
        }),
      ),
    ).toBe("Pat Lee is already under Consultant for Fall 2026.");
    // Put back where they were picked up from: nothing to do and nothing to say.
    expect(
      refused(
        place(firm, fall, {
          memberId: "pat",
          name: "Pat Lee",
          from: position("board"),
          to: position("board"),
        }),
      ),
    ).toBe("");
  });
});

describe("putting a person on a team", () => {
  it("adds a newcomer as the manager of a team with none, else as a consultant", () => {
    const first = done(
      place(firm, fall, { memberId: "new", name: "Dana Kim", from: null, to: project("p-tail") }),
    );
    expect(first.commands).toEqual([
      {
        type: "project.save",
        id: "p-tail",
        client: "Tailspin Toys",
        semester: fall,
        team: [{ memberId: "new", role: "pm" }],
      },
    ]);
    expect(first.undo).toEqual([
      { type: "project.save", id: "p-tail", client: "Tailspin Toys", semester: fall, team: [] },
    ]);
    expect(first.said).toBe("Dana Kim added to Tailspin Toys as project manager.");
    const second = done(
      place(firm, fall, { memberId: "new", name: "Dana Kim", from: null, to: project("p-north") }),
    );
    expect(second.commands[0]).toMatchObject({
      team: [
        { memberId: "pat", role: "pm" },
        { memberId: "ana", role: "junior-pm" },
        { memberId: "new", role: "consultant" },
      ],
    });
  });

  it("moves someone from another team with what they were on it", () => {
    const change = done(
      place(firm, fall, {
        memberId: "ana",
        name: "Ana Ruiz",
        from: project("p-north"),
        to: project("p-tail"),
      }),
    );
    expect(change.commands).toEqual([
      {
        type: "project.save",
        id: "p-tail",
        client: "Tailspin Toys",
        semester: fall,
        team: [{ memberId: "ana", role: "junior-pm" }],
      },
      {
        type: "project.save",
        id: "p-north",
        client: "Northwind Bakery",
        semester: fall,
        team: [{ memberId: "pat", role: "pm" }],
      },
    ]);
    expect(change.undo.map((command) => "id" in command && command.id)).toEqual([
      "p-north",
      "p-tail",
    ]);
    expect(change.undo[0]).toMatchObject({ team: [{ memberId: "pat" }, { memberId: "ana" }] });
    expect(change.said).toBe(
      "Ana Ruiz moved from Northwind Bakery to Tailspin Toys as junior project manager.",
    );
  });

  it("takes the role that was chosen, and adds without moving when asked to keep", () => {
    const change = done(
      place(firm, fall, {
        memberId: "ana",
        name: "Ana Ruiz",
        from: project("p-north"),
        to: project("p-tail"),
        role: "consultant",
        keep: true,
      }),
    );
    expect(change.commands).toHaveLength(1);
    expect(change.commands[0]).toMatchObject({ team: [{ memberId: "ana", role: "consultant" }] });
  });

  it("makes no change for someone already on the team, or a project that is gone", () => {
    expect(
      refused(
        place(firm, fall, {
          memberId: "ana",
          name: "Ana Ruiz",
          from: null,
          to: project("p-north"),
        }),
      ),
    ).toBe("Ana Ruiz is already on the Northwind Bakery team.");
    expect(
      refused(
        place(firm, fall, { memberId: "ana", name: "Ana Ruiz", from: null, to: project("gone") }),
      ),
    ).toBe("That project is no longer listed.");
  });
});

describe("taking a person off", () => {
  it("removes a position and gives it back with its office on undo", () => {
    const change = done(
      takeOff(firm, fall, { memberId: "pat", name: "Pat Lee", from: position("board") }),
    );
    expect(change.commands).toEqual([
      { type: "position.remove", memberId: "pat", position: "board", semester: fall },
    ]);
    expect(change.undo).toEqual([
      {
        type: "position.assign",
        memberId: "pat",
        position: "board",
        office: "President",
        semesters: [fall],
      },
    ]);
    expect(change.said).toBe("Pat Lee removed from Executive Board.");
  });

  it("removes someone from a team and puts the whole team back on undo", () => {
    const change = done(
      takeOff(firm, fall, { memberId: "pat", name: "Pat Lee", from: project("p-north") }),
    );
    expect(change.commands[0]).toMatchObject({ team: [{ memberId: "ana", role: "junior-pm" }] });
    expect(change.undo[0]).toMatchObject({
      team: [
        { memberId: "pat", role: "pm" },
        { memberId: "ana", role: "junior-pm" },
      ],
    });
    expect(change.said).toBe("Pat Lee removed from Northwind Bakery.");
  });

  it("says so when they are no longer there", () => {
    expect(
      refused(takeOff(firm, fall, { memberId: "new", name: "Dana Kim", from: position("pm") })),
    ).toBe("Dana Kim is no longer under Project Manager.");
    expect(
      refused(takeOff(firm, fall, { memberId: "new", name: "Dana Kim", from: project("p-tail") })),
    ).toBe("Dana Kim is no longer on that team.");
  });
});

describe("changing what a person is on a team", () => {
  it("saves the team with the new role and the old team on undo", () => {
    const change = done(
      changeRole(firm, {
        memberId: "ana",
        name: "Ana Ruiz",
        projectId: "p-north",
        role: "consultant",
      }),
    );
    expect(change.commands[0]).toMatchObject({
      team: [
        { memberId: "pat", role: "pm" },
        { memberId: "ana", role: "consultant" },
      ],
    });
    expect(change.undo[0]).toMatchObject({
      team: [
        { memberId: "pat", role: "pm" },
        { memberId: "ana", role: "junior-pm" },
      ],
    });
    expect(change.said).toBe("Ana Ruiz is now consultant on Northwind Bakery.");
  });

  it("makes no change for the same role or someone not on the team", () => {
    expect(
      refused(
        changeRole(firm, {
          memberId: "ana",
          name: "Ana Ruiz",
          projectId: "p-north",
          role: "junior-pm",
        }),
      ),
    ).toBe("");
    expect(
      refused(
        changeRole(firm, {
          memberId: "new",
          name: "Dana Kim",
          projectId: "p-north",
          role: "pm",
        }),
      ),
    ).toBe("Dana Kim is no longer on that team.");
  });
});
