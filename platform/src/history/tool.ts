// The tool a member's connected AI uses to look things up in Slice's history
// (src/history/history.ts, docs/history.md). It only reads. A skill that needs Slice's records
// tells the AI to call this, in place of carrying a copy of them.
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { TOOL_HINTS } from "../member-apps/tools";
import { MembershipError } from "../membership/contracts";
import type { Identity, State } from "../membership/contracts";
import { readsHistory } from "../membership/domain";
import { authorizeMember } from "../platform/access";
import { currentMembers, HISTORY_PAGE } from "./history";
import type { HistoryAnswer, HistoryAsk, HistoryReader } from "./history";

/** Answers a question about Slice's history for one reader. */
export type AskHistory = (ask: () => HistoryAsk, reader: HistoryReader) => Promise<HistoryAnswer>;

const DESCRIPTION = `Look things up in Slice's own history: who was a member in which academic year, who held which office, which clients Slice worked for and who was on each team, and who has graduated. It only reads.

Set "about" to one of:
- "overview": which years and semesters the records cover, and when they were loaded. Start here.
- "people", with "q" (part of a name): the people recorded under that name.
- "person", with "id" (from "people"): everything recorded about one person.
- "term", with "semester" such as "Fall 2025": that semester's officers, projects and teams.
- "client", with "q" (part of the client's name): one client across semesters.
- "alumni": people recorded as graduated, or as likely to have.
- "notes": the written history, and what the records do not cover.
Lists come ${HISTORY_PAGE} at a time; ask again with "page" while the answer says "more".

Names and titles are as the records wrote them, and each record carries its source: give the period and the source for every claim. One person whose name was written two ways appears as two people, so say when you are not sure two entries are the same person. An entry shows what was written down at the time. It gives nobody access to anything.

For members who can see the member directory. Standing, studies and contact details are told only to Slice's admins.`;

const input = z
  .object({
    about: z.enum([
      "overview",
      "people",
      "person",
      "term",
      "client",
      "alumni",
      "notes",
      "details",
      "tables",
    ]),
    recordedIn: z
      .string()
      .max(40)
      .optional()
      .describe('For details: a roster year such as "2026–27", or "Alumni records".'),
    q: z.string().max(80).optional().describe("Part of a name, for people and client."),
    id: z.string().max(40).optional().describe('A person\'s ID from "people", for person.'),
    semester: z.string().max(20).optional().describe('Such as "Fall 2025", for term.'),
    page: z.number().int().min(1).max(1000).optional().describe("Which page of a list."),
  })
  .strict();

/** The question a call asks, or a refusal that says what is missing. */
export function askedBy(said: z.infer<typeof input>): HistoryAsk {
  const need = (value: string | undefined, name: string) => {
    if (!value?.trim()) throw new MembershipError(400, `"${said.about}" needs "${name}".`);
    return value;
  };
  switch (said.about) {
    case "people":
      return { about: "people", q: said.q, page: said.page };
    case "person":
      return { about: "person", id: need(said.id, "id") };
    case "term":
      return { about: "term", semester: need(said.semester, "semester") };
    case "client":
      return { about: "client", q: need(said.q, "q") };
    case "alumni":
      return { about: "alumni", page: said.page };
    case "details":
      return { about: "details", recordedIn: said.recordedIn, page: said.page };
    default:
      return { about: said.about };
  }
}

const refused = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });

export function registerHistoryTool(
  server: McpServer,
  history: AskHistory,
  identity: Identity,
  loadState: () => Promise<State>,
) {
  server.registerTool(
    "slice_history",
    { description: DESCRIPTION, inputSchema: input, annotations: TOOL_HINTS.reads },
    async (said) => {
      try {
        // Membership and what this person is shown are worked out again on every call.
        const state = await loadState();
        const member = authorizeMember(state, identity);
        if (!readsHistory(state, member))
          return refused("Slice's history is for members who can see the member directory.");
        const told = await history(() => askedBy(said), {
          members: currentMembers(state.members),
          details: member.owner ? "all" : "none",
        });
        if (told.status !== 200) return refused(String(told.body.error));
        return {
          content: [{ type: "text" as const, text: JSON.stringify(told.body) }],
          structuredContent: told.body,
        };
      } catch (error) {
        return refused(
          error instanceof MembershipError
            ? error.message
            : "Slice OS could not read its history just now. Try again in a moment.",
        );
      }
    },
  );
}
