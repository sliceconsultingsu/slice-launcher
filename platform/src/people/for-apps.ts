// What an app's page is told about one person: what that person said about themselves, as any
// member who is told who they are is shown it on the person's page on Slice OS, so an app shows
// a profile from Slice OS and keeps no copy of its own.
//
// An app's code is written by the people who run it, so anything its page is told, they could
// keep. The rule is the one for positions and teams (`appSeesFirm`): a page is told about
// someone only when the person using the app and everyone who runs it are shown the member
// directory, where each of them could open that person's page themselves. It is one person at a
// time, never a list, and never a phone number or an email address.
import type { MemberApp, SharedDetails, State, Member } from "../membership/contracts";
import { appSeesFirm } from "../membership/domain";
import { sharedDetails } from "../membership/profile-facts";
import { assignedRole, semesterOf } from "../membership/semester";
import { PICTURE_PATH, pictureFor } from "../history/for-apps";

/** Where an app's page asks for one person, by their member ID, at the app's own address. */
export const PEOPLE_PATH = "/__slice/people";

/** One person as an app's page is told them. */
export interface PersonForApp {
  id: string;
  name: string;
  /** The position Slice assigned for the semester it is now, or what they wrote. */
  role: string;
  /**
   * Their Slice OS picture at the app's own address, for an app a Slice admin has said is told
   * people's details (src/history/for-apps.ts). Null for every other app, and for no picture.
   */
  picture: string | null;
  /** What they said about themselves, without the phone number. Null when they said nothing. */
  details: SharedDetails | null;
}

/**
 * One active member for the page of one app, or null when the page is not told: the person
 * using the app or someone who runs it is not shown the directory, or there is no active member
 * by that ID. The two are answered alike, so a page cannot tell which it was.
 */
export function personForApp(
  state: State,
  viewer: Member,
  app: Pick<MemberApp, "id" | "historyDetails">,
  id: string,
  today: Date = new Date(),
): PersonForApp | null {
  if (!appSeesFirm(state, viewer, app.id)) return null;
  const person = state.members.find((member) => member.id === id && member.status === "active");
  if (!person) return null;
  return {
    id: person.id,
    name: person.name || "Member",
    role: assignedRole(person.positions, semesterOf(today)) || person.title,
    picture: pictureFor(state, app, person.id) ? `${PICTURE_PATH}/${person.id}` : null,
    details: person.details ? sharedDetails(person.details) : null,
  };
}
