// What a person says about themselves, as it is kept, shared and shown. Plain functions with no
// React and no storage, so the server, the page and a member's AI all work from the same rules.
import type { Experience, MemberDetails, SharedDetails } from "./contracts";

/**
 * Profile changes one person may make in a day, from the page and their AI together. Each one adds
 * an entry to access history. A profile is filled in a part at a time, and each job is a save of
 * its own, so the cap leaves room for that.
 */
export const PROFILE_EDITS_PER_DAY = 40;

/** A profile with nothing said, for a page to start from. */
export const BLANK_DETAILS: MemberDetails = {
  phone: "",
  university: "",
  school: "",
  major: "",
  year: "",
  joinedSemester: "",
  graduationSemester: "",
  skills: [],
};

/** Jobs in the order a profile lists them: the newest start first, and a current one before a past one. */
export function inProfileOrder<T extends Pick<Experience, "startMonth" | "endMonth">>(
  jobs: readonly T[],
): T[] {
  return [...jobs].sort(
    (a, b) =>
      b.startMonth.localeCompare(a.startMonth) ||
      Number(Boolean(a.endMonth)) - Number(Boolean(b.endMonth)),
  );
}

/**
 * What is kept after a save. `sent` replaces what was `kept`, except that the about text, the
 * LinkedIn address and the experience stay as they were when `sent` leaves them out. Answers
 * undefined when nothing at all is said, so a record of blanks is never kept.
 */
export function detailsAfter(
  kept: MemberDetails | undefined,
  sent: MemberDetails,
): MemberDetails | undefined {
  const about = sent.about ?? kept?.about ?? "";
  const linkedin = sent.linkedin ?? kept?.linkedin ?? "";
  const experience = inProfileOrder(sent.experience ?? kept?.experience ?? []);
  const short = listedDetails(sent);
  delete short.linkedin;
  const { skills, ...words } = short;
  if (
    skills.length + experience.length === 0 &&
    !about &&
    !linkedin &&
    !Object.values(words).some(Boolean)
  )
    return undefined;
  return {
    ...short,
    ...(about ? { about } : {}),
    ...(linkedin ? { linkedin } : {}),
    ...(experience.length > 0 ? { experience } : {}),
  };
}

/** The details as another member is shown them: no phone number and no AI marks. */
export function sharedDetails(details: MemberDetails): SharedDetails {
  const shared: SharedDetails & { phone?: string } = {
    ...details,
    ...(details.experience
      ? {
          experience: details.experience.map((job) => {
            const told = { ...job };
            delete told.fromAi;
            return told;
          }),
        }
      : {}),
  };
  delete shared.phone;
  return shared;
}

/**
 * The details as the lists everyone is sent carry them, for the few who are sent them at all
 * (the person and Slice's admins): without the long parts, which a person's page asks for.
 */
export function listedDetails(details: MemberDetails): MemberDetails {
  const listed = { ...details };
  delete listed.about;
  delete listed.experience;
  return listed;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-06" as "Jun 2026". */
export const monthName = (month: string) =>
  `${MONTHS[Number(month.slice(5, 7)) - 1] ?? ""} ${month.slice(0, 4)}`.trim();
/** When a job ran, such as "Jun 2025 to Aug 2025" or "Jan 2026 to now". */
export const jobDates = (job: Pick<Experience, "startMonth" | "endMonth">) =>
  `${monthName(job.startMonth)} to ${job.endMonth ? monthName(job.endMonth) : "now"}`;

/** A person's studies on one line, such as "Finance, Whitman School, Syracuse University". */
export const studiesLine = (details: Pick<MemberDetails, "major" | "school" | "university">) =>
  [details.major, details.school, details.university].filter(Boolean).join(", ");

/** The parts of a profile a person fills in themselves, and whether each has anything in it. */
export function profileParts(details: MemberDetails | SharedDetails | undefined) {
  return [
    { name: "About", filled: Boolean(details?.about) },
    { name: "Experience", filled: (details?.experience?.length ?? 0) > 0 },
    {
      name: "Studies",
      filled: Boolean(details && (details.university || details.school || details.major)),
    },
    { name: "Good at", filled: (details?.skills.length ?? 0) > 0 },
    { name: "LinkedIn", filled: Boolean(details?.linkedin) },
  ];
}
