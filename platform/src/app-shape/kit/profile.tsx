// A person's profile, read from Slice OS: what they said about themselves, as a member is shown
// it on the person's page there. An app shows it and keeps no copy, so it is never out of date
// and nobody fills in a second profile. Slice OS decides who is told what (docs/member-apps.md):
// never a phone number or an email address, and nothing unless the person using the app and the
// people who run it are shown the member directory.
import { useEffect, useState } from "react";
import { Empty, Person, Row, Rows, Section } from "./index";
import { onOpenPage } from "./where";

/** One job, internship or other piece of work a person listed. */
export type Job = {
  title: string;
  employer: string;
  kind: string;
  /** As "2026-06". */
  startMonth: string;
  /** As "2026-08". Left out, or "", for work that is still going on. */
  endMonth?: string;
  city?: string;
  summary?: string;
};
/** A person as Slice OS tells an app's page of them. */
export type PersonProfile = {
  id: string;
  name: string;
  /** Their position at Slice this semester, or what they wrote. */
  role: string;
  /** Their picture's address at this app, when Slice OS shows this app pictures. */
  picture: string | null;
  /** What they said about themselves. Null when they have said nothing. */
  details: {
    about?: string;
    experience?: Job[];
    university?: string;
    school?: string;
    major?: string;
    year?: string;
    joinedSemester?: string;
    graduationSemester?: string;
    /** What they are good at, in their words. */
    skills?: string[];
    linkedin?: string;
  } | null;
};

const asked = new Map<string, Promise<PersonProfile | null>>();
/** One person, asked for once. On an open page nobody is asked about, and the answer is null. */
export const askPerson = (id: string): Promise<PersonProfile | null> => {
  if (onOpenPage()) return Promise.resolve(null);
  let answer = asked.get(id);
  if (!answer) {
    answer = fetch(`/__slice/people/${encodeURIComponent(id)}`)
      .then((response) => (response.ok ? (response.json() as Promise<PersonProfile>) : null))
      .catch(() => {
        // Not kept, so the next screen that asks tries again.
        asked.delete(id);
        return null;
      });
    asked.set(id, answer);
  }
  return answer;
};

/**
 * One person's profile from Slice OS, by their member ID: undefined until Slice OS has answered
 * (or while there is no ID yet), and null when this app is not told about them, which on a
 * screen open to people outside Slice is everyone.
 */
export function usePerson(id: string | null | undefined): PersonProfile | null | undefined {
  const [found, setFound] = useState<{ id: string; person: PersonProfile | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let showing = true;
    void askPerson(id).then((person) => {
      if (showing) setFound({ id, person });
    });
    return () => {
      showing = false;
    };
  }, [id]);
  if (id && onOpenPage()) return null;
  return id && found?.id === id ? found.person : undefined;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (month: string) =>
  `${MONTHS[Number(month.slice(5, 7)) - 1] ?? ""} ${month.slice(0, 4)}`.trim();
/** When a job ran, such as "Jun 2025 to Aug 2025" or "Jan 2026 to now". */
export const jobDates = (job: Pick<Job, "startMonth" | "endMonth">) =>
  `${monthName(job.startMonth)} to ${job.endMonth ? monthName(job.endMonth) : "now"}`;
/**
 * A person's LinkedIn address as a link, if it is LinkedIn's own: Slice OS keeps no other, and
 * nothing else is ever made a link. The kit itself holds no address (scripts/build-kit.test.mjs).
 */
function linkedinOf(address: string | undefined): { href: string; shown: string } | null {
  if (!address) return null;
  try {
    const url = new URL(address);
    if (url.protocol !== "https:" || url.hostname !== "www.linkedin.com") return null;
    return { href: url.href, shown: `linkedin.com${url.pathname}` };
  } catch {
    return null;
  }
}

/** A profile that has been read, drawn as Slice OS draws a person's page. */
export function ProfileCards({ person }: { person: PersonProfile }) {
  const said = person.details;
  const jobs = said?.experience ?? [];
  const skills = said?.skills ?? [];
  const studies = [
    { label: "University", value: said?.university },
    { label: "School", value: said?.school },
    { label: "Major", value: said?.major },
    { label: "Year", value: said?.year },
    { label: "Graduates", value: said?.graduationSemester },
  ].filter((row) => row.value);
  const linkedin = linkedinOf(said?.linkedin);
  const nothing = !said?.about && !jobs.length && !studies.length && !skills.length && !linkedin;
  return (
    <div className="kit-profile">
      <header className="kit-profile-head">
        <Person name={person.name} picture={person.picture} size={64} />
        <div>
          <h2>{person.name}</h2>
          {person.role && <p>{person.role}</p>}
          {said?.joinedSemester && (
            <p className="kit-profile-note">At Slice since {said.joinedSemester}</p>
          )}
        </div>
      </header>
      {nothing && (
        <Empty title="Nothing added yet">
          <p>{person.name} has not filled in their profile on Slice OS.</p>
        </Empty>
      )}
      {said?.about && (
        <Section title="About">
          <p className="kit-profile-words">{said.about}</p>
        </Section>
      )}
      {jobs.length > 0 && (
        <Section title="Experience">
          <ul className="kit-jobs">
            {jobs.map((job, at) => (
              <li key={`${at}-${job.startMonth}-${job.title}`}>
                <h3>{job.title}</h3>
                <p>
                  {job.employer} <span aria-hidden="true">·</span> {job.kind}
                </p>
                <p className="kit-profile-note">
                  {jobDates(job)}
                  {job.city ? ` · ${job.city}` : ""}
                </p>
                {job.summary && <p className="kit-profile-words">{job.summary}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {studies.length > 0 && (
        <Section title="Studies">
          <Rows>
            {studies.map((row) => (
              <Row key={row.label} label={row.label}>
                {row.value}
              </Row>
            ))}
          </Rows>
        </Section>
      )}
      {skills.length > 0 && (
        <Section title="Good at">
          <ul className="kit-chips">
            {skills.map((skill) => (
              <li key={skill}>{skill}</li>
            ))}
          </ul>
        </Section>
      )}
      {linkedin && (
        <Section title="How to reach">
          <Rows>
            <Row label="LinkedIn">
              <a className="kit-link" href={linkedin.href} target="_blank" rel="noreferrer">
                {linkedin.shown}
              </a>
            </Row>
          </Rows>
        </Section>
      )}
    </div>
  );
}

/**
 * One person's profile from Slice OS, by their member ID: their picture or initials, name and
 * role, then a card for each part they filled in. It says so while it loads, and when this app
 * is not told about the person.
 */
export function Profile({ id }: { id: string | null | undefined }) {
  const person = usePerson(id);
  if (person === undefined)
    return (
      <p className="kit-profile-wait" role="status">
        Loading the profile…
      </p>
    );
  if (person === null)
    return (
      <Empty title="Profile not available">
        <p>Slice OS does not show this app that person&apos;s profile.</p>
      </Empty>
    );
  return <ProfileCards person={person} />;
}
