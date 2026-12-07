// The two tools a member's connected AI uses on the member's own profile: one reads it, one adds
// a job to it. They act for the signed-in member only, on that member's profile only, and through
// the same rule as the profile page (the "profile.update" command, src/membership/domain.ts), so
// an AI can do nothing the page cannot.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { runTool, TOOL_HINTS } from "../member-apps/tools";
import { authorizeMember } from "../platform/access";
import {
  ABOUT_LENGTH,
  EXPERIENCE_KINDS,
  EXPERIENCE_LIMIT,
  MembershipError,
  MONTH,
} from "./contracts";
import type { Experience, Identity, Mutation, State } from "./contracts";
import { applyCommand } from "./domain";
import {
  BLANK_DETAILS,
  inProfileOrder,
  PROFILE_EDITS_PER_DAY,
  profileParts,
} from "./profile-facts";
import { assignedRole, semesterOf } from "./semester";

/** Where the profile is kept; the membership repository in production. */
export interface ProfileStore {
  load(): Promise<State>;
  commit(before: State, mutation: Mutation): Promise<void>;
  actionsSince(actorId: string, action: string, since: string): Promise<number>;
}

const READ = `Get the signed-in member's own Slice OS profile: their name, role, what they wrote about themselves, their experience (jobs, internships, research and other work), studies, what they say they are good at, how to reach them, and the positions Slice assigned them. Read this before adding experience, so nothing is added twice. It reads only the member's own profile, never anyone else's. Example: "What is on my Slice profile?"`;

const ADD = `Add one job, internship or other piece of work to the signed-in member's own Slice OS profile, for example from their resume. Call slice_profile first and do not add something that is already there. Give only what the member's own material says: do not guess dates, places or descriptions. The entry is marked on the member's profile as added by their AI until they open it there and save it, so tell them to check it. Other members who can see the profile are shown its experience. This cannot change or remove an entry; the member does that on their profile page.`;

const job = z
  .object({
    title: z.string().trim().min(1).max(120).describe('The job title, such as "Summer analyst".'),
    employer: z.string().trim().min(1).max(120).describe("The employer or organization."),
    kind: z.enum(EXPERIENCE_KINDS),
    startMonth: z.string().regex(MONTH).describe('When it started, as "2025-06".'),
    endMonth: z
      .union([z.literal(""), z.string().regex(MONTH)])
      .optional()
      .describe('When it ended, as "2025-08". Leave out while the member is still there.'),
    city: z.string().trim().max(80).optional(),
    summary: z
      .string()
      .trim()
      .max(ABOUT_LENGTH)
      .optional()
      .describe("What the member did there, in a few plain sentences."),
  })
  .strict();

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A member's own profile, as their AI is told it. */
export function ownProfile(state: State, identity: Identity, now = new Date()) {
  const member = authorizeMember(state, identity);
  const details = member.details ?? BLANK_DETAILS;
  return {
    name: member.name,
    role: assignedRole(member.positions, semesterOf(now)) || member.title,
    email: member.email,
    about: details.about ?? "",
    experience: details.experience ?? [],
    studies: {
      university: details.university,
      school: details.school,
      major: details.major,
      year: details.year,
      graduationSemester: details.graduationSemester,
    },
    goodAt: details.skills,
    joinedSlice: details.joinedSemester,
    phone: details.phone,
    linkedin: details.linkedin ?? "",
    positions: member.positions ?? [],
    notFilledIn: profileParts(member.details)
      .filter((part) => !part.filled)
      .map((part) => part.name),
    experienceKinds: EXPERIENCE_KINDS,
    experienceLimit: EXPERIENCE_LIMIT,
  };
}

/** Adds one job to the member's own profile, marked as added by their AI. */
export async function addExperience(
  store: ProfileStore,
  identity: Identity,
  said: z.infer<typeof job>,
  now = new Date(),
) {
  const state = await store.load();
  const member = authorizeMember(state, identity);
  // A profile is saved with its name, and only the member can say what theirs is.
  if (!member.name.trim())
    throw new MembershipError(
      400,
      "This profile has no name yet. The member adds it on their Slice OS profile; then try again.",
    );
  const details = member.details ?? BLANK_DETAILS;
  const jobs = details.experience ?? [];
  const entry: Experience = {
    title: said.title,
    employer: said.employer,
    kind: said.kind,
    startMonth: said.startMonth,
    endMonth: said.endMonth ?? "",
    city: said.city ?? "",
    summary: said.summary ?? "",
    fromAi: true,
  };
  if (entry.endMonth && entry.endMonth < entry.startMonth)
    throw new MembershipError(400, "The job ends before it starts.");
  if (
    jobs.some(
      (kept) =>
        same(kept.title, entry.title) &&
        same(kept.employer, entry.employer) &&
        kept.startMonth === entry.startMonth,
    )
  )
    throw new MembershipError(400, "That is already on the profile. Nothing was added.");
  if (jobs.length >= EXPERIENCE_LIMIT)
    throw new MembershipError(
      400,
      `A profile holds up to ${EXPERIENCE_LIMIT} entries of experience. The member can remove one on their profile page.`,
    );
  const since = new Date(now.getTime() - 86400_000).toISOString();
  if ((await store.actionsSince(member.id, "profile.update", since)) >= PROFILE_EDITS_PER_DAY)
    throw new MembershipError(
      429,
      "This profile has been changed many times today. Try again tomorrow.",
    );
  const mutation = applyCommand(
    state,
    identity.subject,
    {
      type: "profile.update",
      name: member.name,
      title: member.title,
      details: { ...details, experience: inProfileOrder([...jobs, entry]) },
    },
    { id: crypto.randomUUID(), now: now.toISOString() },
  );
  await store.commit(state, mutation);
  return {
    added: entry,
    experience: mutation.state.members.find((m) => m.id === member.id)?.details?.experience ?? [],
    note: "Added, and marked for the member to check. Ask them to open their profile on Slice OS, look it over and save it.",
  };
}

export function registerProfileTools(server: McpServer, store: ProfileStore, identity: Identity) {
  server.registerTool(
    "slice_profile",
    { description: READ, inputSchema: z.object({}).strict(), annotations: TOOL_HINTS.reads },
    // Membership is worked out again on every call.
    () => runTool(async () => ownProfile(await store.load(), identity)),
  );
  server.registerTool(
    "slice_profile_add_experience",
    { description: ADD, inputSchema: job, annotations: TOOL_HINTS.writes },
    (said) => runTool(() => addExperience(store, identity, said)),
  );
}
