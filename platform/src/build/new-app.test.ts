import { describe, expect, it, vi } from "vitest";
import type { AppView, Command, View } from "../membership/contracts";
import { appIdProblem } from "../member-apps/rules";
import {
  blankApp,
  blankSkill,
  BLANK_PURPOSE,
  BLANK_SKILL_PURPOSE,
  neutralSkillId,
  startSkill,
  startSkillCommand,
  startSkillProblem,
  untitledSkillName,
  isUntitled,
  neutralId,
  startApp,
  startCommand,
  startProblem,
  untitledName,
} from "./new-app";

const app = (
  id: string,
  name: string,
  latest = 0,
  managers: string[] = ["ana"],
  manage = true,
): AppView => ({
  id,
  canOpen: true,
  canManage: manage,
  canEdit: manage,
  // Named as an owner, or managing it only as a Slice admin, or just a viewer.
  role: !manage ? "viewer" : managers.includes("ana") ? "owner" : null,
  visibility: "private",
  managers: ["Ana Example"],
  owners: [{ id: "ana", name: "Ana Example", title: "" }],
  ...(manage ? { settings: { id, visibility: "private", managers, editors: [], people: [] } } : {}),
  member: {
    name,
    description: "What it is for.",
    live: false,
    ...(manage
      ? {
          manage: {
            powers: [],
            liveVersion: null,
            preview: null,
            latest,
            publicApproved: false,
            publicRequestedBy: null,
            brief: null,
            tools: null,
          },
        }
      : {}),
  },
});
const view = (apps: AppView[], overrides: Partial<View> = {}): View => ({
  revision: 3,
  organization: "Slice Consulting",
  firm: { semester: "Fall 2026", positions: [], projects: [] },
  me: {
    id: "ana",
    email: "ana@example.test",
    name: "Ana Example",
    title: "",
    status: "active",
    levelId: "member",
    allow: [],
    deny: [],
    owner: false,
    joinedAt: "2026-11-18",
    signedIn: true,
  },
  permissions: [],
  members: [],
  levels: [],
  catalog: [],
  apps,
  appHost: "slice.example",
  files: false,
  making: { used: apps.length, most: 5, saves: false, skills: { used: 0, most: 5 } },
  ...overrides,
});

describe("what a new app is called", () => {
  it("is Untitled Project and the lowest number not in use", () => {
    expect(untitledName([])).toBe("Untitled Project 1");
    expect(untitledName(["Untitled Project 1", "Kickoff checklist"])).toBe("Untitled Project 2");
    expect(untitledName(["Untitled Project 1", "Untitled Project 3"])).toBe("Untitled Project 2");
    expect(untitledName(["Untitled Project 2"])).toBe("Untitled Project 1");
    // Only the exact pattern counts as a number in use.
    expect(untitledName(["Untitled Project 1 copy", "untitled project 1"])).toBe(
      "Untitled Project 1",
    );
  });

  it("knows a name it gave from one a person or their AI chose", () => {
    expect(isUntitled("Untitled Project 12")).toBe(true);
    expect(isUntitled("Untitled Project 0")).toBe(false);
    expect(isUntitled("Untitled Project")).toBe(false);
    expect(isUntitled("My Untitled Project 1")).toBe(false);
  });

  it("counts only the apps this person is named as running", () => {
    const command = startCommand(
      view([
        app("p-aaaaaa", "Untitled Project 1", 0, ["max"]),
        app("p-bbbbbb", "Untitled Project 2", 1),
      ]),
      "p-cccccc",
    );
    expect(command).toEqual({
      type: "memberapp.create",
      id: "p-cccccc",
      name: "Untitled Project 1",
      description: BLANK_PURPOSE,
    });
  });
});

describe("the address a new app gets", () => {
  it("says nothing about the app and is one the launcher accepts", () => {
    for (let round = 0; round < 200; round += 1) {
      const id = neutralId();
      expect(id).toMatch(/^p-[bcdfghjkmnpqrstvwxz2-9]{6}$/);
      expect(appIdProblem(id, [])).toBeNull();
    }
  });

  it("is made only from signs that are not misread and spell nothing", () => {
    // 27 and 255 point past the last sign, so they are thrown away and more is asked for.
    const rounds = [[0, 26, 27, 53, 255, 18], [12, 31], [58]];
    const asked: number[] = [];
    const every = neutralId((count) => {
      asked.push(count);
      return Uint8Array.from(rounds.shift() ?? []);
    });
    expect(every).toBe("p-b94zr9");
    expect(asked).toEqual([6, 2, 1]);
    expect(every).not.toMatch(/[aeiouyl01]/);
  });

  it("gives every sign the same chance", () => {
    // Every value a byte can hold, in order: each of the 27 signs must come out equally often.
    let next = 0;
    const inOrder = (count: number) =>
      Uint8Array.from({ length: count }, () => {
        next += 1;
        return (next - 1) % 256;
      });
    const signs = Array.from({ length: 36 }, () => neutralId(inOrder).slice(2)).join("");
    const counts = new Map<string, number>();
    for (const sign of signs) counts.set(sign, (counts.get(sign) ?? 0) + 1);
    expect(next).toBeLessThanOrEqual(256);
    expect([...counts.values()]).toEqual(Array.from({ length: 27 }, () => 8));
  });

  it("differs from one press to the next", () => {
    expect(new Set(Array.from({ length: 50 }, () => neutralId())).size).toBe(50);
  });
});

describe("the empty app a second press of plus goes back to", () => {
  it("is one this person started and nothing was published to", () => {
    expect(blankApp(view([]))).toBeNull();
    expect(blankApp(view([app("p-aaaaaa", "Untitled Project 1")]))).toBe("p-aaaaaa");
    // Built on, renamed, or someone else's: not it.
    expect(blankApp(view([app("p-aaaaaa", "Untitled Project 1", 1)]))).toBeNull();
    expect(blankApp(view([app("kickoff", "Kickoff checklist")]))).toBeNull();
    expect(blankApp(view([app("p-aaaaaa", "Untitled Project 1", 0, ["max"])]))).toBeNull();
    expect(blankApp(view([app("p-aaaaaa", "Untitled Project 1", 0, [], false)]))).toBeNull();
    // One this person edits is its owner's to build on, not theirs to be sent back to.
    const edited = { ...app("p-aaaaaa", "Untitled Project 1"), role: "editor" as const };
    expect(blankApp(view([{ ...edited, canManage: false }]))).toBeNull();
  });

  it("is the lowest-numbered when there are several", () => {
    expect(
      blankApp(
        view([app("p-bbbbbb", "Untitled Project 10"), app("p-aaaaaa", "Untitled Project 2")]),
      ),
    ).toBe("p-aaaaaa");
  });
});

describe("why someone cannot start another app", () => {
  it("is the limit, said with what to do about it", () => {
    expect(startProblem(view([]))).toBeNull();
    expect(
      startProblem(
        view([], { making: { used: 4, most: 5, saves: false, skills: { used: 0, most: 5 } } }),
      ),
    ).toBeNull();
    expect(
      startProblem(
        view([], { making: { used: 5, most: 5, saves: false, skills: { used: 0, most: 5 } } }),
      ),
    ).toBe(
      "You have 5 apps, the most one member can have. Delete one from its Settings first, or ask a Slice admin.",
    );
    // An owner has no limit.
    expect(
      startProblem(
        view([], { making: { used: 40, most: null, saves: false, skills: { used: 0, most: 5 } } }),
      ),
    ).toBeNull();
  });

  it("is that making apps is switched off", () => {
    expect(startProblem(view([], { appHost: null }))).toBe("Making apps is switched off for now.");
    expect(startProblem(view([], { making: undefined }))).toBe(
      "Making apps is switched off for now.",
    );
  });
});

describe("starting an app from the plus button", () => {
  const conflict = new Error("Membership changed. Reload before saving.");
  const deps = (overrides: Partial<Parameters<typeof startApp>[1]> = {}) => {
    let count = 0;
    return {
      save: vi.fn<(revision: number, command: Command) => Promise<View>>(async () => view([])),
      load: vi.fn(async () => view([], { revision: 4 }) as View),
      changed: (error: unknown) => error === conflict,
      id: () => `p-bbbbb${"bcdfgh"[count++]}`,
      ...overrides,
    };
  };

  it("makes an empty app and answers its ID", async () => {
    const using = deps();
    await expect(startApp(view([]), using)).resolves.toBe("p-bbbbbb");
    expect(using.save).toHaveBeenCalledWith(3, {
      type: "memberapp.create",
      id: "p-bbbbbb",
      name: "Untitled Project 1",
      description: BLANK_PURPOSE,
    });
    expect(using.load).not.toHaveBeenCalled();
  });

  it("goes back to an empty app instead of making another", async () => {
    const using = deps();
    await expect(startApp(view([app("p-aaaaaa", "Untitled Project 1")]), using)).resolves.toBe(
      "p-aaaaaa",
    );
    expect(using.save).not.toHaveBeenCalled();
  });

  it("refuses at the limit without asking the server", async () => {
    const using = deps();
    await expect(
      startApp(
        view([], { making: { used: 5, most: 5, saves: false, skills: { used: 0, most: 5 } } }),
        using,
      ),
    ).rejects.toThrow("You have 5 apps");
    expect(using.save).not.toHaveBeenCalled();
  });

  it("tries again from the latest membership when something else changed first", async () => {
    const save = vi
      .fn<(revision: number, command: Command) => Promise<View>>()
      .mockRejectedValueOnce(conflict)
      .mockResolvedValue(view([]));
    const using = deps({ save });
    await expect(startApp(view([]), using)).resolves.toBe("p-bbbbbc");
    expect(save.mock.calls.map(([revision, command]) => [revision, command.type])).toEqual([
      [3, "memberapp.create"],
      [4, "memberapp.create"],
    ]);
  });

  it("uses the empty app someone's other window made in the meantime", async () => {
    const using = deps({
      save: vi.fn().mockRejectedValue(conflict),
      load: vi.fn(async () => view([app("p-zzzzzz", "Untitled Project 1")]) as View),
    });
    await expect(startApp(view([]), using)).resolves.toBe("p-zzzzzz");
    expect(using.save).toHaveBeenCalledTimes(1);
  });

  it("gives up after three refusals, and at once on anything else", async () => {
    const always = deps({ save: vi.fn().mockRejectedValue(conflict) });
    await expect(startApp(view([]), always)).rejects.toBe(conflict);
    expect(always.save).toHaveBeenCalledTimes(3);
    const other = new Error("You have created many apps today. Try again tomorrow.");
    const once = deps({ save: vi.fn().mockRejectedValue(other) });
    await expect(startApp(view([]), once)).rejects.toBe(other);
    expect(once.save).toHaveBeenCalledTimes(1);
    expect(once.load).not.toHaveBeenCalled();
  });

  it("stops if the person's membership is gone when it looks again", async () => {
    const using = deps({
      save: vi.fn().mockRejectedValue(conflict),
      load: vi.fn(async () => ({ needsEnrollment: true }) as const),
    });
    await expect(startApp(view([]), using)).rejects.toBe(conflict);
  });
});

describe("starting a skill from the plus button", () => {
  const skill = (id: string, name: string, latest = 0): AppView => {
    const made = app(id, name, latest);
    return { ...made, member: { ...made.member!, kind: "skill", added: false } };
  };
  const making = (used: number, most: number | null = 5) => ({
    used: 0,
    most: 5,
    saves: false,
    skills: { used, most },
  });

  it("calls it Untitled Skill and the lowest number not in use, counting skills only", () => {
    expect(untitledSkillName([])).toBe("Untitled Skill 1");
    expect(untitledSkillName(["Untitled Skill 1", "Untitled Skill 3", "Slice slides"])).toBe(
      "Untitled Skill 2",
    );
    const mixed = view([app("p-one", "Untitled Project 1"), skill("s-one", "Untitled Skill 1")]);
    expect(startSkillCommand(mixed, "s-new")).toEqual({
      type: "memberapp.create",
      kind: "skill",
      id: "s-new",
      name: "Untitled Skill 2",
      description: BLANK_SKILL_PURPOSE,
    });
    expect(BLANK_SKILL_PURPOSE).toBe("A new, empty skill.");
  });

  it("gives it an address that says nothing and starts with s", () => {
    const id = neutralSkillId();
    expect(id).toMatch(/^s-[bcdfghjkmnpqrstvwxz23456789]{6}$/);
    expect(appIdProblem(id, [])).toBeNull();
    expect(neutralSkillId(() => new Uint8Array(6))).toBe("s-bbbbbb");
  });

  it("goes back to an empty skill of this person's, never to an empty app", () => {
    expect(blankSkill(view([app("p-one", "Untitled Project 1")]))).toBeNull();
    expect(
      blankSkill(
        view([
          skill("s-two", "Untitled Skill 2"),
          skill("s-one", "Untitled Skill 1"),
          skill("s-built", "Untitled Skill 3", 1),
          skill("s-named", "Slice slides"),
        ]),
      ),
    ).toBe("s-one");
  });

  it("says the limit with what to do about it, and when making is switched off", () => {
    expect(startSkillProblem(view([], { making: making(4) }))).toBeNull();
    expect(startSkillProblem(view([], { making: making(5) }))).toBe(
      "You have 5 skills, the most one member can have. Delete one from its Settings first, or ask a Slice admin.",
    );
    expect(startSkillProblem(view([], { making: making(40, null) }))).toBeNull();
    expect(startSkillProblem(view([], { appHost: null }))).toBe(
      "Making skills is switched off for now.",
    );
  });

  it("makes an empty skill and answers its ID, or the empty one there already is", async () => {
    const save = vi.fn(async () => view([]));
    const deps = { save, load: async () => view([]), changed: () => false, id: () => "s-new" };
    expect(await startSkill(view([app("p-one", "Untitled Project 1")]), deps)).toBe("s-new");
    expect(save).toHaveBeenCalledWith(3, expect.objectContaining({ kind: "skill", id: "s-new" }));
    save.mockClear();
    expect(await startSkill(view([skill("s-one", "Untitled Skill 1")]), deps)).toBe("s-one");
    expect(save).not.toHaveBeenCalled();
    await expect(startSkill(view([], { making: making(5) }), deps)).rejects.toThrow(
      /You have 5 skills/,
    );
  });
});
