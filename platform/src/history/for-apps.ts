// Slice's history as a member app is told it (docs/history.md): what an app's page is told for
// the person using it, and what its server code is told when it asks on that person's behalf.
//
// An app's code is written by the people who run it, so whatever it is told they could keep.
// Two rules follow. An app is told the history only when the person using it and everyone who
// runs it are shown the member directory. And it is told what the records say about people
// beyond their place in Slice only as far as a Slice admin has said for that app.
import { editsApp } from "../membership/app-access";
import type { MemberApp, State } from "../membership/contracts";
import { appSeesFirm, effectivePermissions } from "../membership/domain";
import { storedPhoto } from "../membership/photo";
import { appsOnly, memberAppDescriptor } from "../member-apps/registry";
import { answerHistory, askedAt, currentMembers } from "./history";
import type { HistoryAnswer, HistoryDetails, HistoryReader } from "./history";

type Database = Pick<D1Database, "prepare">;

/** The address, at every app, where a page reads Slice's history. */
export const HISTORY_PATH = "/__slice/history";
/** The address, at an app that is told people's details, of one member's picture. */
export const PICTURE_PATH = "/__slice/pictures";
/**
 * The address an app's server code asks at. It is no real site: every call an app's code makes
 * goes to the outbound Worker (platform/outbound/index.js), which answers this one from here.
 */
export const HISTORY_HOST = "slice.internal";

export const REFUSED = "This app cannot be told Slice's history for you.";

/** How much of people's details a Slice admin has said this app is told. */
export const grantedDetails = (app: Pick<MemberApp, "historyDetails">): HistoryDetails =>
  app.historyDetails?.level ?? "none";

/**
 * Who an app is reading for. A page is never told more than "offered", whatever the app was
 * granted: what a page is told reaches the browser of the person using it, whatever the page
 * then shows. Only the app's server code is told the rest, and decides there who sees it.
 */
export function appReader(
  state: State,
  app: Pick<MemberApp, "historyDetails">,
  through: "page" | "server",
): HistoryReader {
  const granted = grantedDetails(app);
  return {
    // An app that is told people's details is also shown their Slice OS pictures, at its own
    // address: a page cannot load one from anywhere else.
    members: currentMembers(state.members, (member) =>
      granted !== "none" && storedPhoto(member.photo) ? `${PICTURE_PATH}/${member.id}` : null,
    ),
    details: through === "page" && granted === "all" ? "offered" : granted,
  };
}

/** The picture an app's page may be shown for one member, as the name it is stored under. */
export function pictureFor(
  state: State,
  app: Pick<MemberApp, "historyDetails">,
  memberId: string,
): string | null {
  if (grantedDetails(app) === "none") return null;
  const member = state.members.find(
    (item) => item.id === memberId && (item.status === "active" || item.status === "invited"),
  );
  return storedPhoto(member?.photo);
}

/** What the outbound Worker passes on about the request an app's code is answering. */
export interface Asking {
  app: string;
  member: string;
}
export const asking = (value: unknown): Asking | null => {
  const said = value as Partial<Asking> | null;
  return said && typeof said.app === "string" && typeof said.member === "string"
    ? { app: said.app, member: said.member }
    : null;
};

/**
 * Answers an app's server code. `said` names the app and the member whose request the code is
 * answering; it comes from Slice OS itself, never from the app. Everything is worked out again
 * here: that the app exists, that the member is active and may open it, and what it is told.
 */
export async function historyForServer(
  deps: { db: Database; loadState: () => Promise<State> },
  said: unknown,
  path: string,
  search: string,
): Promise<HistoryAnswer> {
  const refused = { status: 403, body: { error: REFUSED } };
  const who = asking(said);
  if (!who) return refused;
  const state = await deps.loadState();
  const app = appsOnly(state).find((item) => item.id === who.app && !item.deletedAt);
  const member = state.members.find((item) => item.id === who.member && item.status === "active");
  if (!app || !member) return refused;
  const opens =
    editsApp(state, member, app.id) ||
    effectivePermissions(state, member, [memberAppDescriptor(app)]).includes(`app.${app.id}.open`);
  if (!opens || !appSeesFirm(state, member, app.id)) return refused;
  return answerHistory(
    deps.db,
    () => askedAt(path, new URLSearchParams(search)),
    appReader(state, app, "server"),
  );
}
