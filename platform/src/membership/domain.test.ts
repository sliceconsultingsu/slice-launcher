import { describe, expect, it } from "vitest";
import {
  applyCommand,
  auditView,
  effectivePermissions,
  enroll,
  emptyState,
  memberView,
  personAbout,
} from "./domain";

const ownerIdentity = { subject: "owner-sub", email: "owner@example.test", emailManaged: true };
const person = { subject: "person-sub", email: "person@example.test", emailManaged: true };
const meta = { id: "event-1", now: "2026-10-04T12:00:00Z" };
function setup() {
  const state = emptyState(ownerIdentity.email);
  return enroll(state, ownerIdentity, meta).state;
}
function run(state: ReturnType<typeof setup>, command: unknown, actor = "owner-sub") {
  return applyCommand(state, actor, command, { ...meta, id: crypto.randomUUID() }).state;
}
describe("membership authorization", () => {
  it("never makes an unknown first visitor owner; pending users see only themselves", () => {
    const result = enroll(emptyState(ownerIdentity.email), person, meta);
    expect(result.state.members[0]).toMatchObject({ status: "pending", owner: false });
    expect(memberView(result.state, person.subject).members).toEqual([]);
    expect(() =>
      run(
        result.state,
        { type: "level.save", name: "Admin", permissions: ["members.manage"] },
        person.subject,
      ),
    ).toThrow();
  });
  it("binds an invitation only to the verified email and does not duplicate sign-ins", () => {
    let s = run(setup(), {
      type: "member.add",
      email: person.email.toUpperCase(),
      name: "Person",
      levelId: "member",
    });
    const invitedId = s.members.find((m) => m.email === person.email)!.id;
    s = enroll(s, person, { ...meta, id: crypto.randomUUID() }).state;
    expect(s.members.find((m) => m.id === invitedId)).toMatchObject({
      subject: person.subject,
      status: "active",
    });
    expect(enroll(s, person, { ...meta, id: crypto.randomUUID() }).state.members).toHaveLength(2);
    expect(() => enroll(s, { ...person, subject: "different-sub" }, meta)).toThrow();
  });
  it("supports custom levels and individual deny overrides", () => {
    let s = setup();
    s = run(s, { type: "level.save", name: "Directory reader", permissions: ["members.read"] });
    const role = s.levels.find((r) => r.name === "Directory reader")!;
    s = enroll(s, person, { ...meta, id: crypto.randomUUID() }).state;
    const id = s.members.find((m) => m.subject === person.subject)!.id;
    s = run(s, {
      type: "member.update",
      id,
      status: "active",
      levelId: role.id,
      allow: [],
      deny: ["members.read"],
      owner: false,
    });
    expect(
      effectivePermissions(
        s,
        s.members.find((m) => m.id === id)!,
      ),
    ).toEqual([]);
    expect(memberView(s, person.subject).members).toEqual([]);
  });
  it("suspension removes access immediately even for an existing identity", () => {
    let s = run(setup(), {
      type: "member.add",
      email: person.email,
      name: "Person",
      levelId: "member",
    });
    s = enroll(s, person, { ...meta, id: crypto.randomUUID() }).state;
    const target = s.members.find((m) => m.subject === person.subject)!;
    s = run(s, {
      type: "member.update",
      id: target.id,
      status: "suspended",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    });
    expect(
      effectivePermissions(
        s,
        s.members.find((m) => m.id === target.id)!,
      ),
    ).toEqual([]);
    expect(
      enroll(s, person, { ...meta, id: crypto.randomUUID() }).state.members.find(
        (m) => m.id === target.id,
      )!.status,
    ).toBe("suspended");
  });
  it("protects the last owner", () => {
    const s = setup();
    expect(() =>
      run(s, {
        type: "member.update",
        id: s.members[0].id,
        status: "suspended",
        levelId: "member",
        allow: [],
        deny: [],
        owner: false,
      }),
    ).toThrow(/Keep at least one active Slice admin/);
  });
  it("rejects self escalation, delegation above authority, and own-role editing", () => {
    let s = run(setup(), {
      type: "level.save",
      name: "Limited admin",
      permissions: ["members.manage", "levels.manage", "members.read"],
    });
    const role = s.levels.find((r) => r.name === "Limited admin")!;
    s = run(s, { type: "member.add", email: person.email, name: "Person", levelId: role.id });
    s = enroll(s, person, { ...meta, id: crypto.randomUUID() }).state;
    const id = s.members.find((m) => m.subject === person.subject)!.id;
    expect(() =>
      run(s, { type: "level.save", name: "Elevated", permissions: ["audit.read"] }, person.subject),
    ).toThrow();
    expect(() =>
      run(s, { type: "level.save", id: role.id, name: role.name, permissions: [] }, person.subject),
    ).toThrow();
    expect(() =>
      run(
        s,
        {
          type: "member.update",
          id,
          status: "active",
          levelId: role.id,
          allow: [],
          deny: [],
          owner: true,
        },
        person.subject,
      ),
    ).toThrow();
  });
  it("validates commands, restricts profile fields, and audits before/after", () => {
    const s = setup();
    expect(() =>
      run(s, { type: "profile.update", name: "Name", title: "", owner: true }),
    ).toThrow();
    const updated = applyCommand(
      s,
      ownerIdentity.subject,
      { type: "profile.update", name: "New name", title: "Project manager" },
      meta,
    );
    expect(updated.state.members[0].name).toBe("New name");
    expect(updated.audit).toMatchObject({ actorId: s.members[0].id, action: "profile.update" });
    expect(updated.audit.before).not.toEqual(updated.audit.after);
  });
  const details = {
    phone: "+1 (315) 555-0100",
    university: "Syracuse University",
    school: "Whitman",
    major: "Finance",
    year: "Junior",
    joinedSemester: "Fall 2025",
    graduationSemester: "Spring 2027",
    skills: ["Excel", "SQL"],
  };
  const profile = (extra: object = {}) => ({
    type: "profile.update",
    name: "Person",
    title: "Analyst",
    ...extra,
  });
  /** An admin, a person who filled in their details, and a manager of members who is no admin. */
  function threePeople() {
    let s = run(setup(), {
      type: "level.save",
      name: "People lead",
      permissions: ["members.manage"],
    });
    const lead = { subject: "lead-sub", email: "lead@example.test", emailManaged: true };
    for (const [who, levelId] of [
      [person, "member"],
      [lead, s.levels.find((level) => level.name === "People lead")!.id],
    ] as const) {
      s = run(s, { type: "member.add", email: who.email, name: "Someone", levelId });
      s = enroll(s, who, { ...meta, id: crypto.randomUUID() }).state;
    }
    s = run(s, profile({ details }), person.subject);
    return { s, lead, personId: s.members.find((m) => m.subject === person.subject)!.id };
  }

  it("saves what a member says about themselves, and leaves it alone when a save does not mention it", () => {
    const { s, personId } = threePeople();
    const saved = () => s.members.find((m) => m.id === personId)!;
    expect(saved().details).toEqual(details);
    // A page that knows only the name and role changes only those.
    const renamed = run(s, profile({ name: "New name" }), person.subject);
    expect(renamed.members.find((m) => m.id === personId)).toMatchObject({
      name: "New name",
      details,
    });
    // Clearing every field leaves no record of blanks behind.
    const blank = { ...details, phone: "", university: "", school: "", major: "", year: "" };
    const cleared = run(
      s,
      profile({ details: { ...blank, joinedSemester: "", graduationSemester: "", skills: [] } }),
      person.subject,
    );
    expect(cleared.members.find((m) => m.id === personId)).not.toHaveProperty("details");
  });

  it("refuses details that are not what the form offers", () => {
    const { s } = threePeople();
    for (const bad of [
      { phone: "call me <script>" },
      { phone: "1".repeat(41) },
      { year: "Fifth year" },
      { joinedSemester: "Autumn 2025" },
      { graduationSemester: "Spring 27" },
      { major: "x".repeat(121) },
      { skills: Array.from({ length: 21 }, (_, at) => `skill ${at}`) },
      { skills: ["x".repeat(41)] },
      { skills: [""] },
      { salary: "100" },
    ])
      expect(
        () => run(s, profile({ details: { ...details, ...bad } }), person.subject),
        JSON.stringify(bad),
      ).toThrow();
    // The same skill typed twice, in any case, is kept once.
    const twice = run(
      s,
      profile({ details: { ...details, skills: ["Excel", "excel", "SQL"] } }),
      person.subject,
    );
    expect(twice.members.find((m) => m.subject === person.subject)!.details!.skills).toEqual([
      "Excel",
      "SQL",
    ]);
  });

  it("shows a member's details to that member and to Slice admins, and to nobody else", () => {
    const { s, lead, personId } = threePeople();
    const seenBy = (subject: string) =>
      memberView(s, subject).members.find((m) => m.id === personId) as Record<string, unknown>;
    expect(memberView(s, person.subject).me.details).toEqual(details);
    expect(seenBy(ownerIdentity.subject).details).toEqual(details);
    // Someone who manages members without being a Slice admin gets the record without them.
    const forLead = seenBy(lead.subject);
    expect(forLead).toMatchObject({ email: person.email, name: "Person" });
    expect(forLead).not.toHaveProperty("details");
    expect(JSON.stringify(memberView(s, lead.subject))).not.toContain("555-0100");
    // Another ordinary member is told nothing about them beyond the directory, if that.
    expect(JSON.stringify(memberView(s, person.subject).members)).not.toContain("555-0100");
  });

  const job = {
    title: "Summer analyst",
    employer: "Northwind Bank",
    kind: "Internship",
    startMonth: "2025-06",
    endMonth: "2025-08",
    city: "New York",
    summary: "Built a pricing model.",
  };
  const current = { ...job, title: "Research assistant", startMonth: "2026-01", endMonth: "" };
  const long = {
    about: "I study finance and like messy data.",
    linkedin: "linkedin.com/in/person-example/",
    experience: [job, { ...current, fromAi: true }],
  };

  it("keeps the about text, the LinkedIn address and the experience, newest job first", () => {
    const { s, personId } = threePeople();
    const saved = (state: typeof s) => state.members.find((m) => m.id === personId)!.details!;
    const full = run(s, profile({ details: { ...details, ...long } }), person.subject);
    expect(saved(full)).toEqual({
      ...details,
      about: long.about,
      // Kept as LinkedIn's own address, whatever was typed around it.
      linkedin: "https://www.linkedin.com/in/person-example",
      experience: [{ ...current, fromAi: true }, job],
    });
    // A page or tool that does not know the three long parts leaves them as they were.
    const older = run(
      full,
      profile({ details: { ...details, major: "Marketing" } }),
      person.subject,
    );
    expect(saved(older)).toMatchObject({ major: "Marketing", about: long.about });
    expect(saved(older).experience).toHaveLength(2);
    // Sent as blank, they are taken away, and nothing is kept in their place.
    const emptied = run(
      full,
      profile({ details: { ...details, about: "", linkedin: "", experience: [] } }),
      person.subject,
    );
    expect(saved(emptied)).toEqual(details);
    // Experience alone is enough for a profile to be kept.
    const blank = {
      phone: "",
      university: "",
      school: "",
      major: "",
      year: "",
      joinedSemester: "",
      graduationSemester: "",
      skills: [],
    };
    const only = run(
      emptied,
      profile({ details: { ...blank, experience: [job] } }),
      person.subject,
    );
    expect(saved(only)).toEqual({ ...blank, experience: [job] });
    const none = run(only, profile({ details: { ...blank, experience: [] } }), person.subject);
    expect(none.members.find((m) => m.id === personId)).not.toHaveProperty("details");
  });

  it("refuses an about text, a LinkedIn address or a job that is not what the profile offers", () => {
    const { s } = threePeople();
    for (const bad of [
      { about: "x".repeat(601) },
      { linkedin: "https://example.test/in/person" },
      { linkedin: "https://linkedin.com.example.test/in/person" },
      { linkedin: "https://user:pass@www.linkedin.com/in/person" },
      { linkedin: "javascript:alert(1)//linkedin.com/in/person" },
      { linkedin: "linkedin.com" },
      { experience: [{ ...job, kind: "Side hustle" }] },
      { experience: [{ ...job, title: "" }] },
      { experience: [{ ...job, startMonth: "June 2025" }] },
      { experience: [{ ...job, endMonth: "2025-05" }] },
      { experience: [{ ...job, summary: "x".repeat(601) }] },
      { experience: [{ ...job, fromAi: false }] },
      { experience: [{ ...job, salary: "100" }] },
      { experience: Array.from({ length: 31 }, () => job) },
    ])
      expect(
        () => run(s, profile({ details: { ...details, ...bad } }), person.subject),
        JSON.stringify(bad).slice(0, 80),
      ).toThrow();
  });

  it("keeps the long parts off every list, and answers a person's page by who is asking", () => {
    const { s: before, lead, personId } = threePeople();
    const s = run(before, profile({ details: { ...details, ...long } }), person.subject);
    const kept = s.members.find((m) => m.id === personId)!;
    const viewer = (subject: string) => s.members.find((m) => m.subject === subject)!;
    // The person's own view carries all of it, for their profile.
    expect(memberView(s, person.subject).me.details).toEqual(kept.details);
    // The member list never does, not even for a Slice admin: the short parts only.
    const listed = memberView(s, ownerIdentity.subject).members.find((m) => m.id === personId);
    expect(listed).toMatchObject({ details: { ...details, linkedin: kept.details!.linkedin } });
    expect(JSON.stringify(memberView(s, ownerIdentity.subject).members)).not.toContain(
      "messy data",
    );
    expect(JSON.stringify(memberView(s, lead.subject))).not.toContain("Northwind Bank");
    // Their page: the person and a Slice admin are sent everything.
    for (const who of [person.subject, ownerIdentity.subject])
      expect(personAbout(kept, viewer(who))).toEqual({
        id: personId,
        whole: true,
        details: kept.details,
      });
    // Anyone else is sent it without the phone number and without the AI marks.
    const shared = personAbout(kept, viewer(lead.subject));
    expect(shared.whole).toBe(false);
    expect(shared.details).toMatchObject({
      about: long.about,
      major: "Finance",
      skills: ["Excel", "SQL"],
    });
    expect(shared.details).not.toHaveProperty("phone");
    expect(JSON.stringify(shared)).not.toContain("555-0100");
    expect(JSON.stringify(shared)).not.toContain("fromAi");
    expect(shared.details!.experience).toHaveLength(2);
    // The state itself is left as it was.
    expect(kept.details!.experience![0]).toHaveProperty("fromAi", true);
    // Someone who has said nothing has nothing to send.
    expect(personAbout(viewer(lead.subject), viewer(person.subject))).toEqual({
      id: viewer(lead.subject).id,
      whole: false,
      details: null,
    });
  });

  it("keeps a member's details out of the access history for everyone but Slice admins", () => {
    const { s } = threePeople();
    const entry = applyCommand(
      s,
      person.subject,
      profile({ details: { ...details, major: "Marketing" } }),
      meta,
    ).audit;
    expect(JSON.stringify(entry)).toContain("555-0100");
    for (const viewer of [undefined, { owner: false }]) {
      const shown = auditView(entry, viewer);
      expect(JSON.stringify(shown)).not.toContain("555-0100");
      expect(shown.after).not.toHaveProperty("details");
      expect(shown.after).toMatchObject({ name: "Person", signedIn: true });
    }
    expect(auditView(entry, { owner: true }).after).toMatchObject({
      details: { ...details, major: "Marketing" },
    });
  });

  it("keeps directory email and administrative fields private", () => {
    let s = run(setup(), {
      type: "member.add",
      email: person.email,
      name: "Person",
      levelId: "member",
    });
    s = enroll(s, person, { ...meta, id: crypto.randomUUID() }).state;
    const view = memberView(s, person.subject);
    expect(view.members).toHaveLength(2);
    expect(view.members[0]).not.toHaveProperty("email");
    expect(view.members[0]).not.toHaveProperty("allow");
    expect(view.levels).toEqual([]);
  });
});

describe("email claims from addresses Google does not manage", () => {
  const unmanaged = { ...person, emailManaged: false };
  it("cannot claim an invitation", () => {
    const s = run(setup(), {
      type: "member.add",
      email: person.email,
      name: "Person",
      levelId: "member",
    });
    expect(() => enroll(s, unmanaged, meta)).toThrowError(/invited/);
    expect(
      enroll(s, person, meta).state.members.find((m) => m.email === person.email),
    ).toMatchObject({
      subject: person.subject,
      status: "active",
    });
  });
  it("cannot claim the owner seat", () => {
    const state = emptyState(ownerIdentity.email);
    expect(() => enroll(state, { ...ownerIdentity, emailManaged: false }, meta)).toThrowError(
      /invited/,
    );
    expect(state.ownerClaimed).toBe(false);
  });
  it("can still sign up as a new pending member", () => {
    const result = enroll(setup(), unmanaged, meta);
    expect(result.state.members.find((m) => m.subject === person.subject)).toMatchObject({
      status: "pending",
      owner: false,
    });
  });
});
describe("membership mutation rejection invariants", () => {
  it("rejects invalid profiles, duplicate names and unknown targets without changing state", () => {
    const s = setup();
    const before = structuredClone(s);
    const member = {
      type: "member.update",
      id: "missing",
      status: "active",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    };
    const cases: [unknown, number][] = [
      [{ type: "profile.update", name: "", title: "" }, 400],
      [{ type: "profile.update", name: "x".repeat(81), title: "" }, 400],
      [{ type: "profile.update", name: "Valid", title: "x".repeat(101) }, 400],
      [{ type: "profile.update", name: "Valid", title: "", email: "other@example.test" }, 400],
      [{ type: "level.save", name: "member", permissions: [] }, 409],
      [{ type: "level.save", id: "unknown", name: "New", permissions: [] }, 400],
      [{ type: "level.save", name: "New", permissions: ["unknown"] }, 400],
      [
        { type: "member.add", name: "Duplicate", email: ownerIdentity.email, levelId: "member" },
        409,
      ],
      [{ type: "member.add", name: "New", email: person.email, levelId: "unknown" }, 400],
      [member, 404],
    ];
    for (const [command, status] of cases) {
      expect(() => run(s, command)).toThrowError(expect.objectContaining({ status }));
      expect(s).toEqual(before);
    }
    expect(() =>
      run(s, { type: "profile.update", name: "Name", title: "" }, "missing-subject"),
    ).toThrowError(expect.objectContaining({ status: 403 }));
  });
  it("requires a verified identity before activation and prevents invalid status transitions", () => {
    const s = run(setup(), {
      type: "member.add",
      name: "Invited",
      email: person.email,
      levelId: "member",
    });
    const target = s.members.find((entry) => entry.email === person.email)!;
    const update = {
      type: "member.update",
      id: target.id,
      status: "active",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    };
    expect(() => run(s, update)).toThrow(/until this person signs in/);
    expect(() => run(s, { ...update, levelId: null })).toThrow(/Assign an access level/);
    const joined = enroll(s, person, meta).state;
    expect(() => run(joined, { ...update, status: "invited" })).toThrow(/already signed in/);
    expect(() => run(joined, { ...update, status: "pending", owner: true })).toThrow(
      /A Slice admin must be active/,
    );
    expect(() =>
      enroll(s, { email: "invalid", subject: "person", emailManaged: true }, meta),
    ).toThrowError(expect.objectContaining({ status: 401 }));
  });
  it("applies role permission removal immediately and retains deny precedence over an explicit allow", () => {
    let s = run(setup(), {
      type: "member.add",
      name: "Person",
      email: person.email,
      levelId: "member",
    });
    s = enroll(s, person, meta).state;
    expect(memberView(s, person.subject).permissions).toContain("members.read");
    s = run(s, { type: "level.save", id: "member", name: "Member", permissions: [] });
    expect(memberView(s, person.subject).members).toEqual([]);
    const target = s.members.find((entry) => entry.subject === person.subject)!;
    s = run(s, {
      type: "member.update",
      id: target.id,
      status: "active",
      levelId: "member",
      allow: ["audit.read"],
      deny: ["audit.read"],
      owner: false,
    });
    expect(memberView(s, person.subject).permissions).toEqual([]);
  });
});

describe("removing a member", () => {
  const other = { subject: "other-sub", email: "other@example.test", emailManaged: true };
  const remove = (id: string) => ({ type: "member.remove", id });
  const idOf = (s: ReturnType<typeof setup>, subject: string) =>
    s.members.find((m) => m.subject === subject)!.id;
  /** An owner, a manager (the person) and a pending newcomer (the other). */
  function withManager() {
    let s = setup();
    s = run(s, {
      type: "level.save",
      name: "Manager",
      permissions: ["members.manage", "members.read"],
    });
    const manager = s.levels.find((l) => l.name === "Manager")!;
    s = enroll(s, person, { ...meta, id: crypto.randomUUID() }).state;
    s = run(s, {
      type: "member.update",
      id: idOf(s, person.subject),
      status: "active",
      levelId: manager.id,
      allow: [],
      deny: [],
      owner: false,
    });
    return enroll(s, other, { ...meta, id: crypto.randomUUID() }).state;
  }

  it("deletes the record, records who removed whom, and lets the person ask again", () => {
    const s = withManager();
    const id = idOf(s, other.subject);
    const result = applyCommand(s, person.subject, remove(id), { ...meta, id: "removal" });
    expect(result.state.members.some((m) => m.id === id)).toBe(false);
    expect(result.state.revision).toBe(s.revision + 1);
    expect(result.audit).toMatchObject({
      action: "member.remove",
      actorId: idOf(s, person.subject),
      targetId: id,
      before: { email: other.email },
      after: null,
    });
    expect(
      s.members.some((m) => m.id === id),
      "the original state is untouched",
    ).toBe(true);
    const again = enroll(result.state, other, { ...meta, id: "again" }).state;
    expect(again.members.find((m) => m.subject === other.subject)).toMatchObject({
      status: "pending",
      levelId: null,
      owner: false,
    });
  });

  it("refuses people who cannot manage members, removing yourself, and unknown members", () => {
    const s = withManager();
    expect(() => run(s, remove(idOf(s, person.subject)), other.subject)).toThrow(
      /do not have permission/,
    );
    expect(() => run(s, remove(idOf(s, person.subject)), person.subject)).toThrow(
      /cannot remove yourself/,
    );
    expect(() => run(s, remove(idOf(s, ownerIdentity.subject)))).toThrow(/cannot remove yourself/);
    expect(() => run(s, remove("nobody"))).toThrow(/Member not found/);
    expect(() => run(s, { ...remove(idOf(s, other.subject)), extra: true })).toThrow();
  });

  it("lets only an owner remove an owner, and nobody remove access beyond their own", () => {
    let s = withManager();
    expect(() => run(s, remove(idOf(s, ownerIdentity.subject)), person.subject)).toThrow(
      /Only a Slice admin/,
    );
    // The other person now holds activity access, which the manager does not.
    s = run(s, {
      type: "member.update",
      id: idOf(s, other.subject),
      status: "active",
      levelId: "member",
      allow: ["audit.read"],
      deny: [],
      owner: false,
    });
    expect(() => run(s, remove(idOf(s, other.subject)), person.subject)).toThrow(
      /beyond your own access/,
    );
    // An owner can remove a second owner; one active owner always remains.
    s = run(s, {
      type: "member.update",
      id: idOf(s, other.subject),
      status: "active",
      levelId: "member",
      allow: [],
      deny: [],
      owner: true,
    });
    s = run(s, remove(idOf(s, other.subject)));
    expect(s.members.filter((m) => m.owner && m.status === "active")).toHaveLength(1);
  });
});

describe("sign-in account IDs stay on the server", () => {
  function invitedAndSignedIn() {
    let s = run(setup(), {
      type: "member.add",
      email: "invited@example.test",
      name: "Invited",
      levelId: "member",
    });
    s = enroll(s, person, { ...meta, id: "person-member" }).state;
    return s;
  }

  it("a manager sees who has signed in, not their account IDs", () => {
    const view = memberView(invitedAndSignedIn(), ownerIdentity.subject);
    expect(JSON.stringify(view)).not.toContain("-sub");
    expect(view.me).toMatchObject({ email: ownerIdentity.email, signedIn: true });
    expect(view.me).not.toHaveProperty("subject");
    const byEmail = Object.fromEntries(view.members.map((m) => ["email" in m ? m.email : m.id, m]));
    expect(byEmail[person.email]).toMatchObject({ signedIn: true, status: "pending" });
    expect(byEmail["invited@example.test"]).toMatchObject({ signedIn: false, status: "invited" });
    for (const member of view.members) expect(member).not.toHaveProperty("subject");
  });

  it("history entries are shown without account IDs", () => {
    const signIn = enroll(emptyState(ownerIdentity.email), person, meta);
    if (!signIn.audit) throw new Error("Expected an audit entry");
    const shown = auditView(signIn.audit);
    expect(JSON.stringify(shown)).not.toContain(person.subject);
    expect(shown.before).toBeNull();
    expect(shown.after).toMatchObject({ email: person.email, signedIn: true });
    expect(shown).toMatchObject({ id: signIn.audit.id, action: "member.signin" });
    // The stored entry is untouched.
    expect(signIn.audit.after).toMatchObject({ subject: person.subject });
    // Entries that hold only an identity, and entries about levels, are handled too.
    expect(
      auditView({ ...signIn.audit, before: { subject: "old" }, after: { subject: "new" } }),
    ).toMatchObject({ before: { signedIn: true }, after: { signedIn: true } });
    const level = { id: "l", name: "Level", permissions: [] };
    expect(auditView({ ...signIn.audit, before: level, after: "text" })).toMatchObject({
      before: level,
      after: "text",
    });
  });
});

describe("the name of someone who has not signed in", () => {
  const save = (id: string, extra: object = {}) => ({
    type: "member.update",
    id,
    status: "invited",
    levelId: "member",
    allow: [],
    deny: [],
    owner: false,
    ...extra,
  });

  it("can be set by whoever manages members, until the person signs in", () => {
    let s = run(setup(), {
      type: "member.add",
      email: person.email,
      name: "Member",
      levelId: "member",
    });
    const id = s.members.find((m) => m.email === person.email)!.id;
    s = run(s, save(id, { name: " Pat Lee " }));
    expect(s.members.find((m) => m.id === id)).toMatchObject({
      name: "Pat Lee",
      status: "invited",
    });
    // A save that names nobody leaves the name alone, and a blank name is refused.
    s = run(s, save(id));
    expect(s.members.find((m) => m.id === id)!.name).toBe("Pat Lee");
    expect(() => run(s, save(id, { name: " " }))).toThrow();
    // Once they have signed in the name is theirs: sending the same one changes nothing, and
    // another one is refused.
    s = enroll(s, person, { ...meta, id: crypto.randomUUID() }).state;
    s = run(s, save(id, { status: "active", name: "Pat Lee" }));
    expect(() => run(s, save(id, { status: "active", name: "Someone Else" }))).toThrow(
      "theirs to change",
    );
    expect(s.members.find((m) => m.id === id)!.name).toBe("Pat Lee");
  });
});

describe("positions and project teams", () => {
  const fall = "Fall 2026";
  const today = new Date("2026-11-30T12:00:00Z");
  /** The owner, an active member (Person) and an invited one (Invited). */
  function firm() {
    let s = run(setup(), {
      type: "member.add",
      email: "invited@example.test",
      name: "Invited",
      levelId: "member",
    });
    s = enroll(s, person, { ...meta, id: "person-member" }).state;
    s = run(s, {
      type: "member.update",
      id: "person-member",
      status: "active",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    });
    s = run(s, { type: "profile.update", name: "Person", title: "Analyst" }, person.subject);
    return { s, invited: s.members.find((m) => m.email === "invited@example.test")!.id };
  }
  const assign = (memberId: string, position: string, extra: object = {}) => ({
    type: "position.assign",
    memberId,
    position,
    office: "",
    semesters: [fall],
    ...extra,
  });
  const project = (client: string, team: object[] = [], extra: object = {}) => ({
    type: "project.save",
    client,
    semester: fall,
    team,
    ...extra,
  });

  it("assigns a position for each semester named, and keeps an office only where there is one", () => {
    let { s } = firm();
    s = run(
      s,
      assign("person-member", "board", {
        office: " VP of Finance ",
        semesters: [fall, "Spring 2027", fall],
      }),
    );
    s = run(s, assign("person-member", "consultant", { office: "Ignored" }));
    expect(s.members.find((m) => m.id === "person-member")!.positions).toEqual([
      { semester: "Spring 2027", position: "board", office: "VP of Finance" },
      { semester: fall, position: "board", office: "VP of Finance" },
      { semester: fall, position: "consultant", office: "" },
    ]);
    // Assigning the same position again for a semester replaces its office.
    s = run(s, assign("person-member", "board", { office: "President" }));
    expect(
      s.members
        .find((m) => m.id === "person-member")!
        .positions!.filter((p) => p.semester === fall),
    ).toEqual([
      { semester: fall, position: "board", office: "President" },
      { semester: fall, position: "consultant", office: "" },
    ]);
  });

  it("takes one position away and leaves no empty list behind", () => {
    let { s } = firm();
    s = run(s, assign("person-member", "pm"));
    const gone = {
      type: "position.remove",
      memberId: "person-member",
      position: "pm",
      semester: fall,
    };
    expect(() => run(s, { ...gone, semester: "Spring 2027" })).toThrow("does not hold");
    s = run(s, gone);
    expect(s.members.find((m) => m.id === "person-member")).not.toHaveProperty("positions");
  });

  it("refuses a position that does not exist, a semester that is not one, and an unknown person", () => {
    const { s } = firm();
    expect(() => run(s, assign("person-member", "intern"))).toThrow();
    expect(() => run(s, assign("person-member", "pm", { semesters: ["Autumn 2026"] }))).toThrow();
    expect(() => run(s, assign("person-member", "pm", { semesters: [] }))).toThrow();
    expect(() => run(s, assign("nobody", "pm"))).toThrow("Member not found.");
  });

  it("lets only someone given the permission assign positions and teams", () => {
    let { s } = firm();
    for (const command of [
      assign("person-member", "board", { office: "President" }),
      project("Northwind"),
    ])
      expect(() => run(s, command, person.subject)).toThrow("do not have permission");
    s = run(s, {
      type: "member.update",
      id: "person-member",
      status: "active",
      levelId: "member",
      allow: ["projects.manage"],
      deny: [],
      owner: false,
    });
    s = run(s, assign("person-member", "pm"), person.subject);
    s = run(s, project("Northwind"), person.subject);
    expect(s.projects).toHaveLength(1);
    // A position is not access: holding one changes no permission.
    const { s: plain } = firm();
    const before = effectivePermissions(
      plain,
      plain.members.find((m) => m.id === "person-member")!,
    );
    const after = run(plain, assign("person-member", "board", { office: "President" }));
    expect(
      effectivePermissions(
        after,
        after.members.find((m) => m.id === "person-member")!,
      ),
    ).toEqual(before);
  });

  it("saves a client's project with its team, managers first, one project a client a semester", () => {
    const made = firm();
    const { invited } = made;
    let { s } = made;
    s = run(s, project(" Northwind "));
    const id = s.projects[0].id;
    expect(s.projects[0]).toEqual({ id, client: "Northwind", semester: fall, team: [] });
    s = run(
      s,
      project(
        "Northwind",
        [
          { memberId: invited, role: "consultant" },
          { memberId: "person-member", role: "pm" },
        ],
        { id },
      ),
    );
    expect(s.projects).toHaveLength(1);
    expect(s.projects[0].team).toEqual([
      { memberId: "person-member", role: "pm" },
      { memberId: invited, role: "consultant" },
    ]);
    expect(() => run(s, project("northwind"))).toThrow("already has a project in Fall 2026");
    // The same client in another semester is another project.
    s = run(s, project("Northwind", [], { semester: "Spring 2027" }));
    expect(s.projects).toHaveLength(2);
    expect(() => run(s, project("Tailspin", [{ memberId: "nobody", role: "pm" }]))).toThrow(
      "Member does not exist.",
    );
    expect(() =>
      run(
        s,
        project("Tailspin", [
          { memberId: invited, role: "pm" },
          { memberId: invited, role: "consultant" },
        ]),
      ),
    ).toThrow("listed twice");
    expect(() => run(s, project("Tailspin", [{ memberId: invited, role: "owner" }]))).toThrow();
    expect(() => run(s, project("Tailspin", [], { id: "missing" }))).toThrow("Project not found.");
    s = run(s, { type: "project.remove", id });
    expect(s.projects.map((p) => p.semester)).toEqual(["Spring 2027"]);
    expect(() => run(s, { type: "project.remove", id })).toThrow("Project not found.");
  });

  it("takes a removed member off every team", () => {
    const made = firm();
    const { invited } = made;
    let { s } = made;
    s = run(
      s,
      project("Northwind", [
        { memberId: invited, role: "consultant" },
        { memberId: "person-member", role: "pm" },
      ]),
    );
    s = run(s, { type: "member.remove", id: invited });
    expect(s.projects[0].team).toEqual([{ memberId: "person-member", role: "pm" }]);
  });

  it("tells someone with the directory everyone's positions and teams, and anyone else only their own", () => {
    const made = firm();
    const { invited } = made;
    let { s } = made;
    s = run(s, assign(invited, "board", { office: "President" }));
    s = run(s, assign("person-member", "pm"));
    s = run(s, project("Northwind", [{ memberId: "person-member", role: "pm" }]));
    s = run(s, project("Tailspin", [{ memberId: invited, role: "pm" }]));
    // A member holds the directory through the Member level.
    const seen = memberView(s, person.subject, { today }).firm;
    expect(seen.semester).toBe(fall);
    expect(seen.positions).toEqual([
      {
        semester: fall,
        position: "board",
        office: "President",
        memberId: invited,
        name: "Invited",
      },
      { semester: fall, position: "pm", office: "", memberId: "person-member", name: "Person" },
    ]);
    expect(seen.projects.map((p) => p.client)).toEqual(["Northwind", "Tailspin"]);
    expect(seen.projects[1].team).toEqual([{ memberId: invited, name: "Invited", role: "pm" }]);
    // In the directory their role is what Slice assigned for this semester, not what they wrote.
    const listed = memberView(s, person.subject, { today }).members;
    expect(listed.find((m) => m.id === "person-member")).toMatchObject({
      title: "Project Manager",
    });
    expect(
      memberView(s, person.subject, { today: new Date("2027-02-01T12:00:00Z") }).members.find(
        (m) => m.id === "person-member",
      ),
    ).toMatchObject({ title: "Analyst" });
    // Without the directory: their own positions, and the teams they are on with their teammates.
    s = run(s, {
      type: "member.update",
      id: "person-member",
      status: "active",
      levelId: "member",
      allow: [],
      deny: ["members.read"],
      owner: false,
    });
    const own = memberView(s, person.subject, { today }).firm;
    expect(own.positions.map((p) => p.memberId)).toEqual(["person-member"]);
    expect(own.projects.map((p) => p.client)).toEqual(["Northwind"]);
    // Suspended: their own positions and no team. Nobody else is shown a suspended person.
    s = run(s, {
      type: "member.update",
      id: "person-member",
      status: "suspended",
      levelId: "member",
      allow: [],
      deny: [],
      owner: false,
    });
    const out = memberView(s, person.subject, { today }).firm;
    expect(out.positions.map((p) => p.memberId)).toEqual(["person-member"]);
    expect(out.projects).toEqual([]);
    const admin = memberView(s, ownerIdentity.subject, { today }).firm;
    expect(admin.positions.map((p) => p.memberId)).toEqual([invited]);
    expect(admin.projects.find((p) => p.client === "Northwind")!.team).toEqual([]);
  });
});
