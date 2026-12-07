import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppGridView } from "../lib/app-grid-view";
import type {
  AppOwner,
  AppView,
  DirectoryMember,
  MemberRecord,
  View,
} from "../membership/contracts";
import { MOST_ICONS, OwnedBy, OwnerChips } from "./owner-chips";
import { inCardOrder, initials, ownersOf, profileUrl, tintOf, TINTS } from "./owners";
import { profileFor } from "./profile";
import { PhotoPicker } from "./photo-picker";
import { ProfileContent, type ProfileLoad } from "./profile-view";

// People as other people see them. Everyone here is invented.
const ana: AppOwner = { id: "ana", name: "Ana Example", title: "Project manager", made: true };
const max: AppOwner = { id: "max", name: "Max Example", title: "" };
const told = (id: string, extra: Partial<AppView> = {}): AppView => ({
  id,
  canOpen: true,
  canManage: false,
  canEdit: false,
  role: "viewer",
  visibility: "private",
  managers: (extra.owners ?? []).map((owner) => owner.name),
  owners: [],
  ...extra,
});
/** An app a member made, as someone it is shared with is told about it. */
const made = (id: string, name: string, extra: Partial<AppView> = {}): AppView =>
  told(id, { member: { name, description: `About ${name}`, live: true }, ...extra });
const record = (extra: Partial<MemberRecord> = {}): MemberRecord => ({
  id: "me",
  email: "riley@example.test",
  name: "Riley Example",
  title: "Consultant",
  status: "active",
  levelId: "member",
  allow: [],
  deny: [],
  owner: false,
  joinedAt: "2026-01-15T12:00:00Z",
  signedIn: true,
  ...extra,
});
const listed = (owner: AppOwner): DirectoryMember => ({
  id: owner.id,
  name: owner.name,
  title: owner.title,
  levelName: "Member",
});
const view = (extra: Partial<View> = {}): View => ({
  revision: 3,
  organization: "Slice Consulting",
  firm: { semester: "Fall 2026", positions: [], projects: [] },
  me: record(),
  permissions: ["members.read"],
  members: [listed(ana), listed(max)],
  levels: [],
  catalog: [],
  apps: [],
  appHost: "slice.example",
  ...extra,
});
const html = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node);
const page = (load: ProfileLoad, id: string) => html(createElement(ProfileContent, { load, id }));
const loaded = (shown: View, id: string) => page({ kind: "loaded", view: shown }, id);

/** A person's icon when they have no picture: a tinted circle with their initials. */
const lettered = (style: string, name: string) =>
  `<span class="${style} tint-${tintOf(name)}" aria-hidden="true">${initials(name)}</span>`;

describe("an app's owners as people", () => {
  it("gives each person one address, whatever is in their ID", () => {
    expect(profileUrl("3f2a-01")).toBe("/people/3f2a-01");
    expect(profileUrl("a b/c")).toBe("/people/a%20b%2Fc");
  });

  it("uses a person's first and last initials for the icon, and M for someone with no name yet", () => {
    expect(initials("ana Example")).toBe("AE");
    expect(initials("Ana María de la Cruz")).toBe("AC");
    expect(initials("ana")).toBe("A");
    expect(initials("  ")).toBe("M");
  });

  it("gives a person the same tint wherever their name is written", () => {
    expect(tintOf("Ana Example")).toBe(tintOf("  ana example "));
    for (const name of ["Ana Example", "Riley Chen", "", "李雷"]) {
      expect(tintOf(name)).toBeGreaterThanOrEqual(0);
      expect(tintOf(name)).toBeLessThan(TINTS);
    }
    // Six tints are of no use if every name lands on one.
    const names = [
      "Ana Example",
      "Riley Chen",
      "Morgan Lee",
      "Olive Park",
      "Noor Aziz",
      "Dana Kim",
    ];
    expect(new Set(names.map(tintOf)).size).toBeGreaterThan(2);
  });

  it("treats an answer from before owners were told as people as having none", () => {
    expect(ownersOf({})).toEqual([]);
    expect(ownersOf(told("notes", { owners: [max] }))).toEqual([max]);
  });

  it("puts whoever started the app first, then the rest by name", () => {
    const zoe: AppOwner = { id: "zoe", name: "Zoe Example", title: "", made: true };
    const order = inCardOrder([max, { id: "bo", name: "bo Example", title: "" }, zoe]);
    expect(order.map((owner) => owner.id)).toEqual(["zoe", "bo", "max"]);
  });
});

describe("the owners on an app's card", () => {
  const chips = (owners: AppOwner[]) => html(createElement(OwnerChips, { owners, app: "Notes" }));

  it("shows nothing for an app with no named owner", () => {
    expect(chips([])).toBe("");
  });

  it("shows each owner's initials as one link to their profile, with who they are in its note", () => {
    const out = chips([max, ana]);
    expect(out).toContain('<ul class="owner-chips" aria-label="Owners of Notes">');
    // Ana started the app, so she is first.
    expect(out.indexOf('href="/people/ana"')).toBeLessThan(out.indexOf('href="/people/max"'));
    expect(out).toContain(
      `<a class="owner-link" href="/people/ana">${lettered("owner-avatar", ana.name)}`,
    );
    // The note is the link's name for a screen reader: who, their role, what they are, where it goes.
    expect(out).toContain(
      '<span class="owner-note"><strong>Ana Example</strong><span class="sr-only">. </span><span>Project manager</span><span class="sr-only">. </span><span>Owner, started this app</span><span class="sr-only">. </span><span class="owner-note-action">View profile</span></span>',
    );
    // Someone with no role has no empty line, and did not start it.
    expect(out).toContain(
      '<strong>Max Example</strong><span class="sr-only">. </span><span>Owner</span>',
    );
  });

  it("counts the owners past the third, and names them for a screen reader", () => {
    const many = ["Ana", "Bo", "Cy", "Di", "Ed"].map((name) => ({
      id: name.toLowerCase(),
      name: `${name} Example`,
      title: "",
    }));
    const out = chips(many);
    expect(out.match(/class="owner-link"/g)).toHaveLength(MOST_ICONS);
    expect(out).toContain(
      '<li class="owner-more"><span aria-hidden="true">+2</span><span class="sr-only">and 2 more: Di Example, Ed Example</span></li>',
    );
  });

  it("is on a card in the launcher only when the app has an owner to show", () => {
    const tile = (owners?: AppOwner[]) =>
      html(
        createElement(AppGridView, {
          state: {
            kind: "ready",
            apps: [
              {
                app: {
                  id: "notes",
                  name: "Notes",
                  description: "",
                  permissions: [],
                  icon: "/n.svg",
                },
                isPrivate: false,
                canManage: false,
                sections: ["firmwide"],
                owners,
              },
            ],
          },
        }),
      );
    expect(tile([ana])).toContain('aria-label="Owners of Notes"');
    expect(tile([])).not.toContain("owner-chips");
    expect(tile()).not.toContain("owner-chips");
  });
});

describe("who owns an app, in a sentence", () => {
  it("makes each name a link to that person's profile", () => {
    expect(html(createElement(OwnedBy, { owners: [ana] }))).toBe(
      'Owned by <a href="/people/ana">Ana Example</a>',
    );
    expect(html(createElement(OwnedBy, { owners: [ana, max] }))).toBe(
      'Owned by <a href="/people/ana">Ana Example</a> and <a href="/people/max">Max Example</a>',
    );
  });
});

describe("one person's profile for a viewer", () => {
  it("is not there for someone the viewer was told nothing about", () => {
    expect(profileFor(view(), "nobody")).toBeNull();
    // Without the member directory, and with no app of theirs to open, Ana is unknown.
    expect(profileFor(view({ members: [], permissions: [] }), "ana")).toBeNull();
  });

  it("shows another member their name, role and apps, and nothing they said about themselves", () => {
    const shown = view({
      apps: [
        made("notes", "Team notes", { owners: [ana, max] }),
        made("ledger", "Ledger", { owners: [max], visibility: "public" }),
        made("plans", "Plans", { owners: [{ ...ana, made: undefined }], visibility: "public" }),
      ],
    });
    expect(profileFor(shown, "ana")).toEqual({
      id: "ana",
      name: "Ana Example",
      title: "Project manager",
      isMe: false,
      rows: [],
      hasPrivate: false,
      apps: [
        {
          id: "plans",
          name: "Plans",
          href: "/build/plans",
          note: "Public",
          made: false,
        },
        {
          id: "notes",
          name: "Team notes",
          href: "/build/notes",
          note: "Private",
          made: true,
        },
      ],
      skills: [],
      positions: [],
      projects: [],
    });
  });

  it("lists the skills they own that the viewer can open, apart from their apps", () => {
    const skill = (id: string, name: string, extra: Partial<AppView> = {}): AppView =>
      told(id, {
        member: { kind: "skill", added: false, name, description: `About ${name}`, live: true },
        ...extra,
      });
    const shown = view({
      apps: [
        made("notes", "Team notes", { owners: [ana] }),
        skill("slides", "Slide basics", { owners: [ana] }),
        skill("memos", "Memo style", { owners: [max], visibility: "public" }),
        // One she owns that this viewer cannot open is not mentioned.
        skill("drafts", "Drafts", { owners: [ana], canOpen: false }),
      ],
    });
    const profile = profileFor(shown, "ana");
    expect(profile?.apps.map((app) => app.name)).toEqual(["Team notes"]);
    expect(profile?.skills).toEqual([
      { id: "slides", name: "Slide basics", href: "/skills/slides", note: "Private", made: true },
    ]);
    expect(profileFor(shown, "max")?.skills.map((item) => item.name)).toEqual(["Memo style"]);
    const html = renderToStaticMarkup(
      createElement(ProfileContent, { load: { kind: "loaded", view: shown }, id: "ana" }),
    );
    expect(html).toContain('<h2 id="profile-skills">Skills</h2>');
    expect(html).toContain('<a href="/skills/slides">Slide basics</a>');
    expect(html).toContain("Only the skills you can open are listed.");
    // Someone with no skill to show has no Skills section at all.
    const none = renderToStaticMarkup(
      createElement(ProfileContent, {
        load: {
          kind: "loaded",
          view: view({ apps: [made("notes", "Team notes", { owners: [ana] })] }),
        },
        id: "ana",
      }),
    );
    expect(none).not.toContain("profile-skills");
  });

  it("is there for the owner of an app the viewer is on, even without the member directory", () => {
    const shown = view({
      members: [],
      permissions: [],
      apps: [made("notes", "Team notes", { owners: [ana] })],
    });
    expect(profileFor(shown, "ana")).toMatchObject({ name: "Ana Example", rows: [] });
    expect(profileFor(shown, "max")).toBeNull();
  });

  it("shows a person all of their own, and says it is theirs", () => {
    const mine = profileFor(
      view({
        me: record({
          details: {
            phone: "+1 (315) 555-0100",
            university: "Syracuse University",
            school: "",
            major: "Finance",
            year: "Junior",
            joinedSemester: "Fall 2025",
            graduationSemester: "",
            skills: ["Excel", "SQL"],
          },
        }),
      }),
      "me",
    )!;
    expect(mine.isMe).toBe(true);
    expect(mine.hasPrivate).toBe(true);
    expect(mine.rows).toEqual([
      { label: "Email", value: "riley@example.test" },
      { label: "Member since", value: "Jan 2026" },
      { label: "Phone", value: "+1 (315) 555-0100" },
      { label: "University", value: "Syracuse University" },
      { label: "School", value: "" },
      { label: "Major", value: "Finance" },
      { label: "Year", value: "Junior" },
      { label: "Joined the firm", value: "Fall 2025" },
      { label: "Graduates", value: "" },
      { label: "Skills", value: "Excel, SQL" },
    ]);
  });

  it("shows someone who manages members the address and standing, and a Slice admin the rest", () => {
    const pat = record({
      id: "pat",
      name: "Pat Lee",
      email: "pat@example.test",
      status: "suspended",
      details: {
        phone: "+1 (315) 555-0142",
        university: "",
        school: "",
        major: "",
        year: "",
        joinedSemester: "",
        graduationSemester: "",
        skills: [],
      },
    });
    // The server sends what a person said about themselves to them and to Slice admins only, so
    // a membership admin's copy of the record has none of it.
    const { details: _private, ...withoutDetails } = pat;
    void _private;
    const manager = profileFor(view({ members: [withoutDetails] }), "pat")!;
    expect(manager.status).toBe("suspended");
    expect(manager.hasPrivate).toBe(false);
    expect(manager.rows.map((row) => row.label)).toEqual(["Email", "Member since"]);
    const admin = profileFor(view({ me: record({ owner: true }), members: [pat] }), "pat")!;
    expect(admin.hasPrivate).toBe(true);
    expect(admin.rows).toContainEqual({ label: "Phone", value: "+1 (315) 555-0142" });
  });

  it("lists the positions and project teams the viewer was told, newest first", () => {
    const shown = view({
      firm: {
        semester: "Fall 2026",
        positions: [
          {
            semester: "Fall 2026",
            position: "board",
            office: "President",
            memberId: "ana",
            name: "Ana Example",
          },
          {
            semester: "Fall 2026",
            position: "pm",
            office: "",
            memberId: "max",
            name: "Max Example",
          },
          {
            semester: "Spring 2026",
            position: "consultant",
            office: "",
            memberId: "ana",
            name: "Ana Example",
          },
        ],
        projects: [
          {
            id: "p2",
            client: "Northwind Bakery",
            semester: "Fall 2026",
            team: [
              { memberId: "ana", name: "Ana Example", role: "pm" },
              { memberId: "max", name: "Max Example", role: "consultant" },
            ],
          },
          { id: "p1", client: "Contoso Clinic", semester: "Spring 2026", team: [] },
        ],
      },
    });
    const profile = profileFor(shown, "ana")!;
    expect(profile.positions).toEqual([
      { semester: "Fall 2026", position: "board", office: "President" },
      { semester: "Spring 2026", position: "consultant", office: "" },
    ]);
    expect(profile.projects).toEqual([
      { id: "p2", client: "Northwind Bakery", semester: "Fall 2026", role: "pm" },
    ]);
  });

  it("is there for a teammate named on the viewer's project team, without the member directory", () => {
    // What someone without the directory is told: their own positions and the teams they are on.
    const shown = view({
      members: [],
      permissions: [],
      firm: {
        semester: "Fall 2026",
        positions: [],
        projects: [
          {
            id: "p2",
            client: "Northwind Bakery",
            semester: "Fall 2026",
            team: [
              { memberId: "me", name: "Riley Example", role: "consultant" },
              { memberId: "ana", name: "Ana Example", role: "pm" },
            ],
          },
        ],
      },
    });
    expect(profileFor(shown, "ana")).toMatchObject({
      name: "Ana Example",
      title: "",
      rows: [],
      apps: [],
      projects: [{ id: "p2", client: "Northwind Bakery", semester: "Fall 2026", role: "pm" }],
    });
    expect(profileFor(shown, "max")).toBeNull();
  });

  it("gives someone known only by a position that position as their role", () => {
    const shown = view({
      members: [],
      firm: {
        semester: "Fall 2026",
        positions: [
          {
            semester: "Fall 2026",
            position: "board",
            office: "President",
            memberId: "ivy",
            name: "Ivy Example",
          },
        ],
        projects: [],
      },
    });
    expect(profileFor(shown, "ivy")).toMatchObject({
      name: "Ivy Example",
      title: "President, Executive Board",
    });
  });

  it("names a full record's role as the position Slice assigned for this semester", () => {
    const me = record({
      title: "Analyst",
      positions: [{ semester: "Fall 2026", position: "pm", office: "" }],
    });
    expect(profileFor(view({ me }), "me")!.title).toBe("Project Manager");
    expect(profileFor(view({ me: record({ title: "Analyst" }) }), "me")!.title).toBe("Analyst");
  });
});

describe("the profile page", () => {
  it("says it is loading, in words", () => {
    expect(page({ kind: "loading" }, "ana")).toContain('<p role="status">Loading the profile…</p>');
  });

  it("offers sign-in to someone signed out, and says nothing about the person", () => {
    const out = page({ kind: "signed-out" }, "ana");
    expect(out).toContain('href="/api/auth/google/start"');
    expect(out).not.toContain("Ana");
  });

  it("says so when it could not be loaded", () => {
    expect(page({ kind: "failed" }, "ana")).toContain(
      '<p class="notice error-notice" role="alert">This profile could not be loaded. Refresh the page to try again.</p>',
    );
  });

  it("sends someone with no member profile yet to their account", () => {
    const out = page({ kind: "loaded", view: { needsEnrollment: true } }, "ana");
    expect(out).toContain("Finish setting up your account to see people on Slice.");
    expect(out).toContain('href="/account"');
  });

  it("says who can be seen when the person is not one of them, without saying whether they exist", () => {
    const out = loaded(view(), "nobody");
    expect(out).toContain("<h1>Profile not available</h1>");
    expect(out).toContain("anyone in the member directory, of the owners of the apps");
    expect(out).not.toContain("profile-summary");
  });

  it("shows another member's name, role and apps, with one heading and no way to edit", () => {
    const out = loaded(view({ apps: [made("notes", "Team notes", { owners: [ana] })] }), "ana");
    expect(out.match(/<h1>/g)).toHaveLength(1);
    expect(out).toContain(lettered("profile-avatar", "Ana Example"));
    expect(out).toContain("<h1>Ana Example</h1><p>Project manager</p>");
    expect(out).toContain('<h2 id="profile-apps">Apps</h2>');
    expect(out).toContain(
      '<li><a href="/build/notes">Team notes</a><span class="field-note">Started it · Private</span></li>',
    );
    expect(out).toContain("Only the apps you can open are listed.");
    expect(out).not.toContain("Edit profile");
    expect(out).not.toContain('id="profile-about"');
    expect(out).not.toContain("@");
  });

  it("says so plainly when the person owns no app the viewer can open", () => {
    expect(loaded(view(), "max")).toContain("<p>Max does not own an app that you can open.</p>");
    // With no role given, the line under the name is the firm.
    expect(loaded(view(), "max")).toContain("<h1>Max Example</h1><p>Slice Consulting</p>");
  });

  it("gives a person their own page with a way to edit it and who else sees what", () => {
    const out = loaded(view(), "me");
    expect(out).toContain('<a class="secondary-button" href="/account#profile">Edit profile</a>');
    expect(out).toContain('<h2 id="profile-apps">Your apps</h2>');
    expect(out).toContain("<p>You do not own an app yet.</p>");
    expect(out).toContain("<dt>Email</dt><dd>riley@example.test</dd>");
    expect(out).toContain('<dt>Phone</dt><dd class="about-blank">Not added</dd>');
    expect(out).toContain(
      "Other members see your name, your role and your apps. Only you and Slice admins see the rest.",
    );
  });

  it("marks someone who is not active, for a viewer who manages members", () => {
    const pat = record({
      id: "pat",
      name: "Pat Lee",
      email: "pat@example.test",
      status: "invited",
    });
    const out = loaded(view({ members: [pat] }), "pat");
    expect(out).toContain('<span class="status-badge status-invited">Invited</span>');
    expect(out).toContain("You see the email address because you manage members.");
    expect(out).not.toContain("Phone");
  });

  it("lists positions and client projects where the viewer was told any", () => {
    const out = loaded(
      view({
        firm: {
          semester: "Fall 2026",
          positions: [
            {
              semester: "Fall 2026",
              position: "board",
              office: "President",
              memberId: "ana",
              name: "Ana Example",
            },
          ],
          projects: [
            {
              id: "p2",
              client: "Northwind Bakery",
              semester: "Fall 2026",
              team: [{ memberId: "ana", name: "Ana Example", role: "pm" }],
            },
          ],
        },
      }),
      "ana",
    );
    expect(out).toContain('<h2 id="profile-at-slice">At Slice</h2>');
    expect(out).toContain("<dt>Fall 2026</dt><dd>President, Executive Board</dd>");
    expect(out).toContain("<dt>Fall 2026</dt><dd>Northwind Bakery, project manager</dd>");
    // Nothing on record: no empty section.
    expect(loaded(view(), "max")).not.toContain("profile-at-slice");
  });
});

// A person's picture is answered from Slice OS's own address. The one here is invented.
describe("a person's picture", () => {
  const picture = "/api/photos/0123456789abcdef0123456789abcdef";
  const pictured: AppOwner = { ...ana, photo: picture };

  it("is drawn in an owner's icon in place of their letter", () => {
    const chips = html(createElement(OwnerChips, { owners: [pictured, max], app: "Notes" }));
    expect(chips).toContain(
      '<span class="owner-avatar" aria-hidden="true">' +
        `<img src="${picture}" alt="" width="32" height="32" decoding="async"/></span>`,
    );
    // Someone with no picture keeps their initials.
    expect(chips).toContain(lettered("owner-avatar", max.name));
    // The picture is decoration: the link is still named by the note beside it.
    expect(chips).toContain("<strong>Ana Example</strong>");
  });

  it("is on their profile, from wherever the viewer was told it", () => {
    const owned = [made("notes", "Notes", { owners: [pictured] })];
    // Told with the app's owners, to someone who cannot see the member directory.
    const shared = view({ permissions: [], members: [], apps: owned });
    expect(profileFor(shared, "ana")?.photo).toBe(picture);
    // Told with the member directory.
    const directory = view({ members: [{ ...listed(ana), photo: picture }] });
    expect(profileFor(directory, "ana")?.photo).toBe(picture);
    // Told with a project team.
    const team = view({
      permissions: [],
      members: [],
      firm: {
        semester: "Fall 2026",
        positions: [],
        projects: [
          {
            id: "p1",
            client: "Invented Client",
            semester: "Fall 2026",
            team: [{ memberId: "ana", name: "Ana Example", role: "pm", photo: picture }],
          },
        ],
      },
    });
    expect(profileFor(team, "ana")?.photo).toBe(picture);
    // The viewer's own.
    expect(profileFor(view({ me: record({ photo: picture }) }), "me")?.photo).toBe(picture);
    expect(profileFor(view(), "max")).not.toHaveProperty("photo");

    expect(loaded(directory, "ana")).toContain(
      `<span class="profile-avatar" aria-hidden="true"><img src="${picture}"`,
    );
    expect(loaded(view(), "max")).toContain(lettered("profile-avatar", max.name));
  });
});

describe("choosing a picture on My profile", () => {
  const picker = (hasPhoto: boolean) =>
    html(createElement(PhotoPicker, { hasPhoto, onChanged: () => {} }));

  it("offers to add one, or to change or remove the one there is", () => {
    expect(picker(false)).toContain(">Add a picture</button>");
    expect(picker(false)).not.toContain(">Remove</button>");
    expect(picker(true)).toContain(">Change picture</button>");
    expect(picker(true)).toContain(">Remove</button>");
  });

  it("takes a JPEG, PNG or WebP, and says who sees it", () => {
    expect(picker(true)).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(picker(true)).toContain("the people who can see your name");
  });
});
