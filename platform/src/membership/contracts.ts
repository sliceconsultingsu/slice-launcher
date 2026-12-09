import { z } from "zod";
import { apps } from "../lib/apps";
import { SKILL_FOLDER_IDS, type SkillFolderId } from "./skill-folders";
import { knownUseCases, MOST_USE_CASES, USE_CASE_IDS, type UseCaseId } from "./use-cases";

/** What a member can do across Slice. These come from access levels and individual grants. */
export const organizationPermissions = [
  { id: "members.read", label: "View member directory" },
  { id: "members.manage", label: "Add and manage members" },
  { id: "levels.manage", label: "Create and edit access levels" },
  { id: "audit.read", label: "View access history" },
  { id: "projects.manage", label: "Assign positions and project teams" },
];
/** Every permission there is. App permissions come only from each app's own settings. */
export const permissionCatalog = [
  ...organizationPermissions,
  ...apps.flatMap((app) => [
    { id: `app.${app.id}.open`, label: `Open ${app.name}` },
    ...app.permissions.map((permission) => ({
      id: `app.${app.id}.${permission.id}`,
      label: `${app.name}: ${permission.label}`,
    })),
  ]),
];
export interface Identity {
  subject: string;
  email: string;
}
/**
 * A person who signed in through a browser, as enrollment sees them. `emailManaged` says whether
 * the sign-in provider manages the address (for Google: Gmail, or a Workspace account whose hosted
 * domain is the address's domain). Only then may the address claim an invitation or the owner seat.
 */
export interface SignedInIdentity extends Identity {
  emailManaged: boolean;
}
/** The class years a member can say they are in. */
export const CLASS_YEARS = [
  "First year",
  "Sophomore",
  "Junior",
  "Senior",
  "Graduate student",
] as const;
/** A semester as a member picks it, such as "Fall 2026". */
export const SEMESTER = /^(Spring|Summer|Fall) (19|20)\d\d$/;
/** What kind of work one entry of a person's experience was. */
export const EXPERIENCE_KINDS = [
  "Internship",
  "Part-time job",
  "Full-time job",
  "Campus job",
  "Research",
  "Volunteer",
  "Other",
] as const;
/** A year and a month, such as "2026-06". */
export const MONTH = /^(19|20)\d{2}-(0[1-9]|1[0-2])$/;
/** How many entries of experience a profile holds. */
export const EXPERIENCE_LIMIT = 30;
/** How long a person's own words about themselves, or about one job, can be. */
export const ABOUT_LENGTH = 600;
/**
 * One job, internship or other piece of work on a person's profile, the way Alumni Match keeps
 * one, so the two can be brought together later.
 */
export interface Experience {
  title: string;
  /** Where it was: the employer or organization. */
  employer: string;
  kind: (typeof EXPERIENCE_KINDS)[number];
  /** A year and a month, such as "2026-06". */
  startMonth: string;
  /** "" while they are still there. */
  endMonth: string;
  city: string;
  summary: string;
  /**
   * Set while the entry is as the person's AI added it, so their profile can ask them to check it.
   * Saving the entry from the page clears it. Told to the person only.
   */
  fromAi?: true;
}
/**
 * What a member says about themselves beyond their name and role. Other members who are told who
 * the person is are shown all of it but the phone number, on the person's page
 * (`sharedDetails`, src/membership/profile-facts.ts); the phone number is for the member and
 * Slice's admins. The lists everyone is sent, and the access history, carry none of it for other
 * members.
 */
export interface MemberDetails {
  phone: string;
  university: string;
  school: string;
  major: string;
  /** "" when not said. */
  year: "" | (typeof CLASS_YEARS)[number];
  /** The semester they joined the firm, such as "Fall 2025", or "". */
  joinedSemester: string;
  /** The semester they expect to graduate, or "". */
  graduationSemester: string;
  /** What they are good at, in their words. Unrelated to AI skills (docs/skills.md). */
  skills: string[];
  /** A few lines in their own words. Absent when not said, as are the two below. */
  about?: string;
  /** The address of their LinkedIn profile, starting https://www.linkedin.com/. */
  linkedin?: string;
  /** Newest first. */
  experience?: Experience[];
}
/** A member's details as another member is shown them: no phone number, no AI marks. */
export type SharedDetails = Omit<MemberDetails, "phone" | "experience"> & {
  experience?: Omit<Experience, "fromAi">[];
};
/**
 * What one person said about themselves, as answered to someone who is told who they are
 * (`GET /api/membership?person=<id>`). `whole` is true for the person and Slice's admins, who are
 * sent the phone number too. `details` is null when the person has said nothing.
 */
export interface PersonAbout {
  id: string;
  whole: boolean;
  details: MemberDetails | SharedDetails | null;
}
/** The positions a person can hold at the firm, in the order they are listed. */
export const POSITIONS = [
  { id: "board", name: "Executive Board" },
  { id: "council", name: "Executive Council" },
  { id: "pm", name: "Project Manager" },
  { id: "junior-pm", name: "Junior Project Manager" },
  { id: "consultant", name: "Consultant" },
] as const;
export type PositionId = (typeof POSITIONS)[number]["id"];
/** The positions that come with an office of their own, such as "VP of Finance". */
export const OFFICE_POSITIONS: readonly PositionId[] = ["board", "council"];
/**
 * One position a person holds for one semester. Slice assigns it; the person cannot. Someone
 * can hold more than one in a semester, such as a council member who is also a consultant.
 */
export interface Position {
  semester: string;
  position: PositionId;
  /** The office on the board or council, such as "VP of Finance"; "" for every other position. */
  office: string;
}
/** What a person can be on a client's project team. */
export const PROJECT_ROLES = [
  { id: "pm", name: "Project manager" },
  { id: "junior-pm", name: "Junior project manager" },
  { id: "consultant", name: "Consultant" },
] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number]["id"];
/**
 * The work for one client in one semester, and the team on it. The same client in another
 * semester is another project, so a person's past teams are kept as they were.
 */
export interface Project {
  id: string;
  client: string;
  semester: string;
  team: { memberId: string; role: ProjectRole }[];
}
export interface Member {
  id: string;
  subject: string | null;
  email: string;
  name: string;
  /** The member's role at the firm, such as "Project manager". Named before it was called that. */
  title: string;
  /** Absent until the member has filled any of it in. */
  details?: MemberDetails;
  /** Every position Slice has assigned them, newest semester first. Absent with none. */
  positions?: Position[];
  /**
   * The name of their picture in Slice OS's own store (src/membership/photo.ts): a copy of the
   * one on their Google account, made the first time they signed in, or one they chose since.
   * Null once they have taken their picture off, so sign-in does not put Google's back. Absent
   * until the first of those. A record from before pictures were copied holds Google's address
   * here; that counts as absent.
   */
  photo?: string | null;
  status: "pending" | "invited" | "active" | "suspended";
  levelId: string | null;
  allow: string[];
  deny: string[];
  owner: boolean;
  joinedAt: string;
  /**
   * The skills this member added to their AI (docs/skills.md), by ID. Their AI can read a skill
   * only while it is here and they can still open it. Absent with none.
   */
  skills?: string[];
}
export interface Level {
  id: string;
  name: string;
  permissions: string[];
}
/**
 * The three things a person can be on an app (docs/membership.md). A viewer opens it. An editor
 * also changes an app a member made and decides which version is live. An owner also shares it,
 * takes it offline and deletes it. Each role includes the ones before it.
 */
export type AppRole = "viewer" | "editor" | "owner";
/**
 * Who can open one app, who can change it and who owns it, set from the app's Settings. An app
 * with no saved settings is private with nobody added, so only Slice's admins can open it.
 */
export interface AppSettings {
  id: string;
  /** Public: every active member. Private: only the people listed. */
  visibility: "private" | "public";
  /**
   * The app's owners, as member IDs. An owner can change these settings and holds all of the
   * app's permissions. (Named "managers" because that is what owners were called at first; the
   * stored settings keep the name.)
   */
  managers: string[];
  /**
   * The app's editors, as member IDs: only on an app a member made. Missing from settings saved
   * before editors existed, which means nobody.
   */
  editors?: string[];
  /** The app's viewers, each with the extra powers they were given, as the app declares them. */
  people: { memberId: string; powers: string[] }[];
  /**
   * What the app is for: IDs of use cases (src/membership/use-cases.ts), chosen by its owners.
   * Missing from an app nobody has tagged.
   */
  uses?: UseCaseId[];
  /**
   * For a skill only: the folder the launcher files it under (src/membership/skill-folders.ts),
   * chosen by its owners. Missing from a skill in no folder, and from every app.
   */
  folder?: SkillFolderId;
}
/**
 * An app a member made and published through the launcher (docs/member-apps.md). It lives at its
 * own address, `https://<id>.<launcher host>`, and its settings are an AppSettings like any app's.
 */
export interface MemberApp {
  /** Also its address. Never reused, even after the app is deleted. */
  id: string;
  /**
   * Set for a skill (docs/skills.md): files for a member's AI to read, with no address and nothing
   * that runs. It is shared, versioned and owned exactly as an app is. Missing: an app.
   */
  kind?: "skill";
  name: string;
  description: string;
  /** Extra powers its managers can give to named people, as its latest version declares them. */
  powers: { id: string; label: string }[];
  /** The member who created it. Kept after they leave; the app belongs to Slice. */
  createdBy: string;
  createdAt: string;
  /** The version people get, or null before the first publish and while it is offline. */
  live: number | null;
  /** How many versions have been published. */
  latest: number;
  /**
   * When what people get last changed: a version was published live, or another was made live.
   * Missing from an app last changed before this was kept; `createdAt` stands in for it.
   */
  updatedAt?: string;
  /** Set once a Slice admin has saved it as Public. After that its owners can switch it freely. */
  publicApproved: boolean;
  /** The owner waiting for a Slice admin's OK to make it Public, if any. */
  publicRequestedBy: string | null;
  deletedAt: string | null;
  /**
   * Cloudflare's ID for the app's own database, set by the first version published with server
   * code and kept from then on. Null for an app that has only ever had screens.
   */
  database: string | null;
  /**
   * A version only the app's owners and editors are shown, in place of the live one, so they can
   * try it first. Null when there is none.
   */
  preview: number | null;
  /**
   * The tools the live version offers to a member's AI, in short: how many, and a fingerprint of
   * everything an AI is told about them. The tools themselves are in the version's record.
   * Missing or null: none.
   */
  tools?: ToolsSummary | null;
  /**
   * The fingerprint of the tools a Slice admin agreed to, with who and when. An app's tools reach
   * anyone but the person who published them only while this matches `tools`. Missing or null:
   * never.
   */
  toolsApproved?: { digest: string; by: string; at: string } | null;
  /**
   * The endings of the files the live version says it opens, from its app.json (docs/files.md,
   * "Opening a file with an app"). Missing or empty: none, so it is offered for no file.
   */
  opens?: string[];
  /**
   * How much of what Slice's history says about a person beyond their place in Slice this app is
   * told (docs/history.md), with which Slice admin said so and when. "offered" is what people
   * gave so members could reach them, and their studies and work; "all" adds the rest, for the
   * app's server code only. Missing or null: none, as for every app until an admin says otherwise.
   */
  historyDetails?: { level: "offered" | "all"; by: string; at: string } | null;
  /**
   * Whether this app's server code may ask the outside model Slice OS is connected to
   * (docs/models.md), with which Slice admin said so and when. What the code sends leaves Slice,
   * so a Slice admin decides, app by app. Missing or null: it may not, as for every app until an
   * admin says otherwise.
   */
  modelAccess?: { by: string; at: string } | null;
  /**
   * Whether people outside Slice can open this app's pages under /open/ and reach its server
   * code under /api/open/ without signing in (docs/member-apps.md, "Pages open to people outside
   * Slice"), with which Slice admin said so and when. An app's pages are written by the people
   * who run it and nobody reads them first, so a Slice admin decides, app by app. Missing or
   * null: only members can open it, as for every app until an admin says otherwise.
   */
  openPages?: { by: string; at: string } | null;
  /**
   * The endings a Slice admin agreed this app may be offered for in Files to the people it is
   * shared with (docs/files.md, "Opening a file with an app"), with who and when. An app's code
   * is reviewed by nobody and is handed a member's file, so a Slice admin decides, app by app.
   * It is the list the admin was shown: an ending the app adds later is not in it. Missing or
   * null: only the people who run the app are offered it.
   */
  filesAllowed?: { opens: string[]; by: string; at: string } | null;
  /**
   * What its maker said when they started it on the Build page the launcher once had, so the
   * message for their AI can be written again at any time. Missing or null for every other app.
   */
  brief?: AppBrief | null;
  /**
   * The app's own icon (src/member-apps/app-icon.ts): the version whose files hold it, and
   * whether it is icon.svg or icon.png. It is the icon of the version that is live, or was last
   * live, or of the first version while nothing has been. Missing or null: the app has none and
   * is shown with a tile made from its name.
   */
  icon?: { version: number; kind: "svg" | "png" } | null;
}
/** How many tools a version offers, and a fingerprint of what an AI is told about them. */
export interface ToolsSummary {
  digest: string;
  count: number;
}
/** A JSON value, as a tool's input is described. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
/**
 * One tool a member app offers to a member's AI (src/member-apps/app-tools.ts). Everything here
 * is read by an AI, so all of it is covered by the fingerprint a Slice admin agrees to.
 */
export interface AppToolDeclaration {
  name: string;
  description: string;
  /** False when calling it can change anything. */
  readOnly: boolean;
  /** The extra power a person needs to be offered it, or null: anyone who can open the app. */
  power: string | null;
  /** A JSON Schema for the input: always an object, limited to what the launcher keeps. */
  input: { [key: string]: Json };
}
/** The two answers the former Build page asked for beyond an app's name and what it is for. */
export interface AppBrief {
  audience: "me" | "team" | "everyone";
  /** Whether it has to remember what people enter, or show people each other's entries. */
  saves: boolean;
}
/** One published version of a member app. Its files are in the launcher's file store. */
export interface VersionRecord {
  appId: string;
  version: number;
  at: string;
  /** The member who published it. */
  publishedBy: string;
  /**
   * Where this publish's files are in the launcher's file store. Unique to the publish, so two
   * publishes at the same moment can never write over each other's files.
   */
  store: string;
  /** The Worker this version's server code was uploaded as, or null for screens only. */
  server: { script: string } | null;
  name: string;
  description: string;
  /** Markdown shown on the app's page in the launcher. */
  guide: string;
  powers: { id: string; label: string }[];
  /** `hash` is set for a skill's files, which are stored once under a fingerprint of their bytes. */
  files: { path: string; type: string; size: number; hash?: string }[];
  /**
   * Set for a version of an app in the shape (src/app-shape): the shape's number. Its `files` are
   * what Slice OS built; `source` lists what the member wrote, which is kept beside them and is
   * what its owners and editors read and change. Missing for an app from before the shape.
   */
  shape?: 1;
  source?: { path: string; type: string; size: number }[];
  /**
   * What this version of an app in the shape counts for itself, from its app.json: a name its
   * screens report with track(), and what the people who run the app are shown it as. Only a
   * name listed here is counted. Missing in versions that count nothing.
   */
  events?: { name: string; label: string }[];
  /**
   * The sections of this version's bar, for an app in the shape: which screen each opens and
   * what it is called, so the people who run the app are shown a screen under the name its
   * members know it by. Missing in versions from before screens were counted.
   */
  sections?: { screen: string; label: string }[];
  /**
   * The endings of the files this version of an app in the shape opens, from its app.json.
   * Missing in versions that open none.
   */
  opens?: string[];
  /** The tools this version offers to a member's AI. Missing in versions with none. */
  tools?: AppToolDeclaration[];
  /** The fingerprint of `tools`, or null with none. */
  toolsDigest?: string | null;
  /**
   * The member whose words `tools` are, set once someone else has saved by hand since they were
   * published, and kept through every later save by hand, by anyone, until a full publish: a
   * save by hand keeps the tools of the version it started from. Such a version's tools are
   * offered to nobody until a Slice admin has agreed to them: the person who saved did not write
   * them, and their author did not write all of the code that now answers them.
   */
  toolsBy?: string;
  /**
   * Set when a person saved this version by hand in the app's workspace: the version they started
   * from, and every file changed by hand since an AI last published. Missing for a version an AI
   * published.
   */
  edit?: {
    base: number;
    paths: string[];
    /** For a skill: files removed by hand since an AI last published. Missing with none. */
    removed?: string[];
  };
}
export interface State {
  revision: number;
  ownerEmail: string | null;
  ownerClaimed: boolean;
  members: Member[];
  levels: Level[];
  apps: AppSettings[];
  memberApps: MemberApp[];
  projects: Project[];
}
export interface Audit {
  id: string;
  at: string;
  actorId: string;
  action: string;
  targetId: string;
  before: unknown;
  after: unknown;
}
/** One thing a member did, as their own overview lists it: no record of anyone is in it. */
export interface OwnAction {
  id: string;
  at: string;
  action: string;
  targetId: string;
}
/**
 * How many of a person's latest actions their overview is sent. The overview adds them up by
 * day, so when this many arrive the oldest day may be cut short and is left out.
 */
export const OWN_ACTIVITY = 60;
export interface Mutation {
  state: State;
  audit: Audit;
}
export interface Meta {
  id: string;
  now: string;
}
/**
 * A member as the app shows them. The sign-in provider's account ID stays on the server; the
 * app only needs to know whether the person has signed in yet.
 */
export type MemberRecord = Omit<Member, "subject" | "photo"> & {
  signedIn: boolean;
  /** Where their picture is answered from, when they have one. */
  photo?: string;
};
export interface DirectoryMember {
  id: string;
  name: string;
  title: string;
  levelName: string;
  /** Where their picture is answered from, when they have one. Told wherever their name is. */
  photo?: string;
}
/**
 * One of an app's owners, as its card and a person's profile show them. The ID is what a profile's
 * address is made from; it is told only to someone who is told the owner's name.
 */
export interface AppOwner {
  id: string;
  name: string;
  /** Their role at the firm, such as "Project manager", or "". */
  title: string;
  /** True when this owner is also the member who started the app. Only on an app a member made. */
  made?: true;
  /** Their picture's address, when they have one. */
  photo?: string;
}
/** A position with who holds it, as the account pages list it. */
export interface PositionView extends Position {
  memberId: string;
  name: string;
  /** Their picture's address, when they have one. */
  photo?: string;
}
/** A project with its team's names, as the account pages list it. */
export interface ProjectView {
  id: string;
  client: string;
  semester: string;
  team: { memberId: string; name: string; role: ProjectRole; photo?: string }[];
}
/**
 * Who holds which position and who is on which project. Someone who can see the member directory
 * is told all of it; anyone else is told their own positions and the teams they are on.
 */
export interface FirmView {
  /** The semester it is now, such as "Fall 2026". */
  semester: string;
  positions: PositionView[];
  projects: ProjectView[];
}
/**
 * The firm's positions and project teams as an app's page is told them, at /__slice/organization
 * on the app's address. It is what the person using the app is already shown on their own
 * account, by name only: no email, phone or picture. The words for each position and team role
 * come with it, so an app keeps working when Slice adds one.
 */
export interface OrganizationView {
  /** The semester it is now, such as "Fall 2026". */
  semester: string;
  positionNames: Record<string, string>;
  roleNames: Record<string, string>;
  positions: (Position & { memberId: string; name: string })[];
  projects: {
    id: string;
    client: string;
    semester: string;
    team: { memberId: string; name: string; role: ProjectRole }[];
  }[];
}
/** What one person is told about one app: enough to draw their launcher and the app's page. */
export interface AppView {
  id: string;
  canOpen: boolean;
  /** Whether this person may do what an owner does: one of its owners, or a Slice admin. */
  canManage: boolean;
  /** Whether this person may do what an editor does: an editor, or anyone who can manage it. */
  canEdit: boolean;
  /**
   * What this person is named as on the app, or null when they are not named. Someone not named
   * may still open a Public app, and a Slice admin may still manage every app.
   */
  role: AppRole | null;
  visibility: AppSettings["visibility"];
  /** Names of the app's active owners; empty unless the viewer can see the member directory or
   * is on this app. */
  managers: string[];
  /** The same owners, in the same order and under the same rule, as people. */
  owners: AppOwner[];
  /** What the app is for, as use case IDs. Left out when its owners chose none. */
  uses?: UseCaseId[];
  /** For a skill: the folder it is filed under. Left out when it is in none. */
  folder?: SkillFolderId;
  /** The full settings, only for someone who can manage the app. */
  settings?: AppSettings & { editors: string[] };
  /** Set for an app a member made (docs/member-apps.md); built-in apps are in the catalog. */
  member?: {
    /** Set for a skill; missing for an app. */
    kind?: "skill";
    /** For a skill: whether this person added it to their AI. */
    added?: boolean;
    name: string;
    description: string;
    /** Where the app's own icon is served from on Slice OS, or null when it has none. */
    icon?: string | null;
    /** Whether a version is live. An offline app opens for nobody. */
    live: boolean;
    /** When what people get last changed, or when it was started if that was never kept. */
    updatedAt?: string;
    /** Only for someone who can edit the app. Named before editors existed. */
    manage?: {
      powers: MemberApp["powers"];
      liveVersion: number | null;
      /** The version only the app's owners and editors are shown, if there is one. */
      preview: number | null;
      latest: number;
      publicApproved: boolean;
      /** The name of the owner waiting for a Slice admin's OK to make it Public, if any. Told
       * only to someone who can manage the app. */
      publicRequestedBy: string | null;
      /**
       * The live version's tools for a member's AI: how many, their fingerprint, and whether a
       * Slice admin has agreed to them. Null with none.
       */
      tools: (ToolsSummary & { approved: boolean }) | null;
      /** What its maker said when they started it on the former Build page, if they did. */
      brief: AppBrief | null;
    };
  };
}
export interface View {
  revision: number;
  organization: string;
  me: MemberRecord;
  permissions: string[];
  members: (DirectoryMember | MemberRecord)[];
  levels: Level[];
  /** The organization permissions a level or member can be given. */
  catalog: typeof organizationPermissions;
  /** One entry per built-in app, then one per member app this person can open or runs. */
  apps: AppView[];
  /** The host member apps live under ("<id>.<appHost>"), or null while they are switched off. */
  appHost: string | null;
  /** Whether Files is switched on (docs/files.md). */
  files: boolean;
  firm: FirmView;
  /** How many people making an app public would reach; only for someone who manages an app. */
  counts?: { active: number; invited: number };
  /**
   * For an active member while member apps are on: how many apps they have made, the most they
   * can have (null: no limit), and whether an app can save data yet (server code switched on).
   */
  making?: {
    used: number;
    most: number | null;
    saves: boolean;
    /** The same count for skills, which are counted apart from apps. */
    skills: { used: number; most: number | null };
  };
}
export class MembershipError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Set when an active member is refused only because they are not on this app. */
    public reason?: "no-app-access",
  ) {
    super(message);
  }
}
// Levels and individual grants carry organization permissions only; app access is set on the app.
const permission = z
  .string()
  .refine(
    (value) => organizationPermissions.some((item) => item.id === value),
    "Unknown permission",
  );
const permissions = z
  .array(permission)
  .max(100)
  .transform((values) => [...new Set(values)].sort());
const id = z.string().min(1).max(80);
const name = z.string().trim().min(1).max(80);
const appDescription = z.string().trim().min(1).max(200);
const appPowers = z
  .array(
    z.strictObject({
      id: z
        .string()
        .max(40)
        .regex(/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/, "A power's ID is lower-case, like notes.edit.")
        .refine((value) => value !== "open", "A power cannot be called open."),
      label: name,
    }),
  )
  .max(20)
  .refine(
    (values) => new Set(values.map((power) => power.id)).size === values.length,
    "A power is listed twice.",
  );
/** A fingerprint of a version's tools, as src/member-apps/app-tools.ts makes it. */
const toolsDigest = z.string().regex(/^[0-9a-f]{32}$/);
const toolsSummary = z
  .strictObject({ digest: toolsDigest, count: z.number().int().min(1).max(50) })
  .nullable()
  .default(null);
/**
 * What an app names a kind of file by (docs/files.md, "Opening a file with an app"): what follows
 * the last full stop of a file's name, in small letters and digits.
 */
export const FILE_ENDING = /^[a-z0-9]{1,10}$/;
/** How many endings one app may say it opens. */
export const MOST_FILE_ENDINGS = 20;
const appOpens = z.array(z.string().regex(FILE_ENDING)).max(MOST_FILE_ENDINGS).default([]);
/** Whether a version's files hold an icon.svg or an icon.png; null: neither. */
const appIconKind = z.enum(["svg", "png"]).nullable().default(null);
export const emailSchema = z
  .email()
  .max(254)
  .transform((value) => value.toLowerCase());
const line = z.string().trim().max(120);
const semester = z.union([z.literal(""), z.string().regex(SEMESTER)]);
const position = z.enum(POSITIONS.map((item) => item.id) as [PositionId, ...PositionId[]]);
const projectRole = z.enum(PROJECT_ROLES.map((item) => item.id) as [ProjectRole, ...ProjectRole[]]);
/**
 * A LinkedIn profile's address as it is kept: https, linkedin.com's own host, and the path alone.
 * Null for anything else, so a link on someone's profile only ever leads to LinkedIn.
 */
export function linkedinAddress(typed: string): string | null {
  const value = typed.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.port) return null;
  if (host !== "linkedin.com" && !host.endsWith(".linkedin.com")) return null;
  const path = url.pathname.replace(/\/+$/, "");
  if (!path) return null;
  return `https://www.linkedin.com${path}`;
}
export const detailsSchema = z.strictObject({
  phone: z
    .string()
    .trim()
    .max(40)
    .regex(/^[0-9+().\- ]*$/, "Use digits, spaces and + ( ) . - only"),
  university: line,
  school: line,
  major: line,
  year: z.union([z.literal(""), z.enum(CLASS_YEARS)]),
  joinedSemester: semester,
  graduationSemester: semester,
  skills: z
    .array(z.string().trim().min(1).max(40))
    .max(20)
    // The same skill typed twice, in any case, is kept once.
    .transform((skills) =>
      skills.filter(
        (skill, at) =>
          skills.findIndex((other) => other.toLowerCase() === skill.toLowerCase()) === at,
      ),
    ),
  // Left out by a page or tool that does not know these three; what is saved then stays.
  about: z.string().trim().max(ABOUT_LENGTH).optional(),
  linkedin: z
    .string()
    .trim()
    .max(200)
    .transform((typed, context) => {
      if (!typed) return "";
      const address = linkedinAddress(typed);
      if (address) return address;
      context.addIssue({
        code: "custom",
        message: "Give a LinkedIn address, such as linkedin.com/in/your-name",
      });
      return z.NEVER;
    })
    .optional(),
  experience: z
    .array(
      z
        .strictObject({
          title: z.string().trim().min(1).max(120),
          employer: z.string().trim().min(1).max(120),
          kind: z.enum(EXPERIENCE_KINDS),
          startMonth: z.string().regex(MONTH),
          endMonth: z.union([z.literal(""), z.string().regex(MONTH)]),
          city: z.string().trim().max(80),
          summary: z.string().trim().max(ABOUT_LENGTH),
          fromAi: z.literal(true).optional(),
        })
        .refine((job) => !job.endMonth || job.endMonth >= job.startMonth, {
          message: "The job ends before it starts.",
        }),
    )
    .max(EXPERIENCE_LIMIT)
    .optional(),
});
export const commandSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("profile.update"),
    name,
    title: z.string().trim().max(100),
    // Left out by a page that only knows the name and role; what is saved then stays as it was.
    details: detailsSchema.optional(),
  }),
  z.strictObject({ type: z.literal("member.add"), email: emailSchema, name, levelId: id }),
  z.strictObject({
    type: z.literal("member.update"),
    id,
    status: z.enum(["pending", "invited", "active", "suspended"]),
    levelId: id.nullable(),
    allow: permissions,
    deny: permissions,
    owner: z.boolean(),
    // Only for someone who has not signed in yet: the name they were added under. Left out, the
    // name stays as it is. Once a person has signed in, their name is theirs to change.
    name: name.optional(),
  }),
  z.strictObject({ type: z.literal("member.remove"), id }),
  // A position for one person, for each semester named. Assigning the same position again for a
  // semester replaces its office.
  z.strictObject({
    type: z.literal("position.assign"),
    memberId: id,
    position,
    office: z.string().trim().max(80),
    semesters: z
      .array(z.string().regex(SEMESTER))
      .min(1)
      .max(8)
      .transform((values) => [...new Set(values)]),
  }),
  z.strictObject({
    type: z.literal("position.remove"),
    memberId: id,
    position,
    semester: z.string().regex(SEMESTER),
  }),
  // The whole of one project, like app.update: its client, its semester and its team.
  z.strictObject({
    type: z.literal("project.save"),
    id: id.optional(),
    client: name,
    semester: z.string().regex(SEMESTER),
    team: z.array(z.strictObject({ memberId: id, role: projectRole })).max(40),
  }),
  z.strictObject({ type: z.literal("project.remove"), id }),
  z.strictObject({ type: z.literal("level.save"), id: id.optional(), name, permissions }),
  // The whole settings document for one app, like member.update and level.save.
  z.strictObject({
    type: z.literal("app.update"),
    id,
    visibility: z.enum(["private", "public"]),
    managers: z
      .array(id)
      .max(50)
      .transform((values) => [...new Set(values)].sort()),
    // Left out by a page loaded before editors existed; the app then keeps the editors it has.
    editors: z
      .array(id)
      .max(50)
      .transform((values) => [...new Set(values)].sort())
      .optional(),
    people: z
      .array(
        z.strictObject({
          memberId: id,
          powers: z
            .array(z.string().min(1).max(80))
            .max(20)
            .transform((values) => [...new Set(values)].sort()),
        }),
      )
      .max(1000),
    // Left out by a page loaded before use cases existed, and by a change that is only about
    // who the app is shared with; the app then keeps the ones it has.
    uses: z
      .array(z.enum(USE_CASE_IDS))
      .max(MOST_USE_CASES)
      .transform((values) => knownUseCases(values))
      .optional(),
    // A skill's folder. Null takes it out of its folder; left out, it keeps the one it has.
    folder: z.enum(SKILL_FOLDER_IDS).nullable().optional(),
  }),
  // Member apps (docs/member-apps.md). The ID's own rules are checked where it is created, so
  // the refusal can say what is wrong with it.
  z.strictObject({
    type: z.literal("memberapp.create"),
    id: z.string().max(80),
    name,
    description: appDescription,
    /** Set to start a skill (docs/skills.md); left out for an app. */
    kind: z.literal("skill").optional(),
    /** For a skill: the folder to file it under. Slice's own folder only for a Slice admin. */
    folder: z.enum(SKILL_FOLDER_IDS).optional(),
    /** Set by the former Build page. The plus button, which replaced it, sends none. */
    brief: z
      .strictObject({ audience: z.enum(["me", "team", "everyone"]), saves: z.boolean() })
      .optional(),
  }),
  // One per published version. The version's files are stored before this is saved.
  z.strictObject({
    type: z.literal("memberapp.publish"),
    id,
    name,
    description: appDescription,
    powers: appPowers,
    /** The app's own database, when this version has server code. */
    database: z.string().min(1).max(80).nullable().default(null),
    /** Store the version for the app's owners and editors only; what is live does not change. */
    preview: z.boolean().default(false),
    /** The tools this version offers to a member's AI, in short. */
    tools: toolsSummary,
    /** Whether this version's files hold the app's own icon, and which kind. */
    icon: appIconKind,
    /** The endings of the files this version opens, from its app.json. */
    opens: appOpens,
  }),
  // Which version people get. null takes the app offline and keeps everything else.
  z.strictObject({
    type: z.literal("memberapp.live"),
    id,
    version: z.number().int().positive().nullable(),
    /**
     * What that version called itself, so the app is described by what is live. Filled in by the
     * server from the version's saved record; anything a browser sends here is replaced.
     */
    as: z
      .strictObject({
        name,
        description: appDescription,
        powers: appPowers,
        tools: toolsSummary,
        icon: appIconKind,
        opens: appOpens,
      })
      .optional(),
  }),
  // Which version the app's owners and editors are shown instead of the live one. null: none.
  z.strictObject({
    type: z.literal("memberapp.preview"),
    id,
    version: z.number().int().positive().nullable(),
  }),
  z.strictObject({ type: z.literal("memberapp.delete"), id }),
  // An owner's OK for a member app's tools to reach the people it is shared with. `approve` is
  // the fingerprint of the tools the owner read; null takes the OK back.
  z.strictObject({ type: z.literal("memberapp.tools"), id, approve: toolsDigest.nullable() }),
  // A Slice admin's say on how much of people's details in Slice's history an app is told. null
  // takes it back.
  z.strictObject({
    type: z.literal("memberapp.history"),
    id,
    details: z.enum(["offered", "all"]).nullable(),
  }),
  // A Slice admin's say on whether an app's server code may ask the outside model (docs/models.md).
  z.strictObject({ type: z.literal("memberapp.model"), id, allow: z.boolean() }),
  // A Slice admin's say on whether people outside Slice can open an app's pages under /open/.
  z.strictObject({ type: z.literal("memberapp.open"), id, allow: z.boolean() }),
  // A Slice admin's say on whether an app is offered in Files to the people it is shared with.
  // `opens` is the list of endings the admin was shown; null takes the say back.
  z.strictObject({
    type: z.literal("memberapp.files"),
    id,
    opens: z.array(z.string().regex(FILE_ENDING)).max(MOST_FILE_ENDINGS).nullable(),
  }),
  // Whether the sender's own AI can read a skill they can open (docs/skills.md). Nobody can add a
  // skill for someone else.
  z.strictObject({ type: z.literal("skill.add"), id, add: z.boolean() }),
]);
export type Command = z.infer<typeof commandSchema>;
