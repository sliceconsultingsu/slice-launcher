// What a person said about themselves, a card for each part: about, experience, studies, what
// they are good at and how to reach them. The same cards make a person's page, where they are
// read, and their own profile, where each has a button that opens it for changing. They show what
// they are given; the server decides what that is.
import type { ReactNode } from "react";
import type { Experience, MemberDetails, SharedDetails } from "../membership/contracts";
import { jobDates } from "../membership/profile-facts";

type Details = MemberDetails | SharedDetails;
/** Opens a part for changing; `at` says which job, or "new" for one more. */
export type EditPart = (
  part: "about" | "studies" | "skills" | "reach" | "experience",
  at?: number | "new",
) => void;

/** The pencil on a round button that opens something for changing. */
export const PENCIL = (
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
    <path
      d="M4 13.5V16h2.5l7.4-7.4-2.5-2.5L4 13.5Zm11.7-6.8a.9.9 0 0 0 0-1.3l-1.1-1.1a.9.9 0 0 0-1.3 0l-.9.9 2.5 2.5.8-1Z"
      fill="currentColor"
    />
  </svg>
);
const PLUS = (
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
    <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </svg>
);

function Card({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  /** The round button at the card's top corner, on a person's own profile. */
  action?: { label: string; icon: ReactNode; press: () => void };
  children: ReactNode;
}) {
  return (
    <section className="account-card fact-card" aria-labelledby={id}>
      <div className="fact-head">
        <h2 id={id}>{title}</h2>
        {action && (
          <button
            className="round-button"
            type="button"
            aria-label={action.label}
            title={action.label}
            onClick={action.press}
          >
            {action.icon}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

/** A person's own words about themselves. Left out for a reader when there are none. */
export function AboutCard({ details, edit }: { details: Details | null; edit?: EditPart }) {
  const about = details?.about ?? "";
  if (!about && !edit) return null;
  return (
    <Card
      id="fact-about"
      title="About"
      action={
        edit && {
          label: about ? "Edit about" : "Add about",
          icon: about ? PENCIL : PLUS,
          press: () => edit("about"),
        }
      }
    >
      {about ? (
        <p className="fact-words">{about}</p>
      ) : (
        <p className="fact-blank">
          A few lines in your own words: what you study, what you have worked on and what you want
          to do next.
        </p>
      )}
    </Card>
  );
}

function Job({
  job,
  at,
  edit,
}: {
  job: Experience | Omit<Experience, "fromAi">;
  at: number;
  edit?: EditPart;
}) {
  return (
    <li className="job">
      <div className="job-text">
        <h3>{job.title}</h3>
        <p>
          {job.employer} <span aria-hidden="true">·</span> {job.kind}
        </p>
        <p className="field-note">
          {jobDates(job)}
          {job.city ? ` · ${job.city}` : ""}
        </p>
        {job.summary && <p className="fact-words">{job.summary}</p>}
        {edit && "fromAi" in job && job.fromAi && (
          <p className="job-check">Your AI added this. Open it, check it and save it to confirm.</p>
        )}
      </div>
      {edit && (
        <button
          className="round-button"
          type="button"
          aria-label={`Edit ${job.title} at ${job.employer}`}
          title="Edit"
          onClick={() => edit("experience", at)}
        >
          {PENCIL}
        </button>
      )}
    </li>
  );
}

/** Jobs, internships and other work, newest first. */
export function ExperienceCard({ details, edit }: { details: Details | null; edit?: EditPart }) {
  const jobs = details?.experience ?? [];
  if (jobs.length === 0 && !edit) return null;
  return (
    <Card
      id="fact-experience"
      title="Experience"
      action={
        edit && { label: "Add experience", icon: PLUS, press: () => edit("experience", "new") }
      }
    >
      {jobs.length === 0 ? (
        <p className="fact-blank">
          Internships, jobs, research and campus work. Add each one with the plus button, or ask
          your connected AI to add them from your resume.
        </p>
      ) : (
        <ul className="job-list">
          {jobs.map((job, at) => (
            <Job key={`${at}-${job.startMonth}-${job.title}`} job={job} at={at} edit={edit} />
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Where and what a person studies. */
export function StudiesCard({ details, edit }: { details: Details | null; edit?: EditPart }) {
  const rows = [
    { label: "University", value: details?.university ?? "" },
    { label: "School", value: details?.school ?? "" },
    { label: "Major", value: details?.major ?? "" },
    { label: "Year", value: details?.year ?? "" },
    { label: "Graduates", value: details?.graduationSemester ?? "" },
  ];
  const said = rows.filter((row) => row.value);
  if (said.length === 0 && !edit) return null;
  return (
    <Card
      id="fact-studies"
      title="Studies"
      action={
        edit && {
          label: said.length ? "Edit studies" : "Add studies",
          icon: said.length ? PENCIL : PLUS,
          press: () => edit("studies"),
        }
      }
    >
      {said.length === 0 ? (
        <p className="fact-blank">Your university, school, major and when you graduate.</p>
      ) : (
        <dl className="about-list">
          {/* A reader is shown what was said; the person also sees what is still blank. */}
          {(edit ? rows : said).map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd className={row.value ? undefined : "about-blank"}>{row.value || "Not added"}</dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  );
}

/**
 * What a person is good at, in their own words. Called "Good at" because "Skills" on Slice OS
 * means AI skills (docs/skills.md).
 */
export function GoodAtCard({ details, edit }: { details: Details | null; edit?: EditPart }) {
  const skills = details?.skills ?? [];
  if (skills.length === 0 && !edit) return null;
  return (
    <Card
      id="fact-good-at"
      title="Good at"
      action={
        edit && {
          label: skills.length ? "Edit what you are good at" : "Add what you are good at",
          icon: skills.length ? PENCIL : PLUS,
          press: () => edit("skills"),
        }
      }
    >
      {skills.length === 0 ? (
        <p className="fact-blank">Such as financial modeling, Excel, interviewing or Python.</p>
      ) : (
        <ul className="chip-list">
          {skills.map((skill) => (
            <li key={skill}>{skill}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** A LinkedIn address as a person reads it, without the https and www at its front. */
export const shortAddress = (address: string) => address.replace(/^https:\/\/(www\.)?/, "");

/**
 * How to reach a person. `email` is given to the person and to whoever manages members; the phone
 * number is in `details` only for the person and Slice admins.
 */
export function ReachCard({
  details,
  email,
  edit,
}: {
  details: Details | null;
  email?: string;
  edit?: EditPart;
}) {
  const phone = details && "phone" in details ? details.phone : "";
  const linkedin = details?.linkedin ?? "";
  if (!email && !phone && !linkedin && !edit) return null;
  return (
    <Card
      id="fact-reach"
      title={edit ? "How to reach you" : "How to reach"}
      action={edit && { label: "Edit how to reach you", icon: PENCIL, press: () => edit("reach") }}
    >
      <dl className="about-list">
        {email && (
          <div>
            <dt>Email</dt>
            <dd>{email}</dd>
          </div>
        )}
        {(phone || edit) && (
          <div>
            <dt>Phone</dt>
            <dd className={phone ? undefined : "about-blank"}>{phone || "Not added"}</dd>
          </div>
        )}
        {(linkedin || edit) && (
          <div>
            <dt>LinkedIn</dt>
            <dd className={linkedin ? undefined : "about-blank"}>
              {linkedin ? (
                <a href={linkedin} target="_blank" rel="noreferrer">
                  {shortAddress(linkedin)}
                </a>
              ) : (
                "Not added"
              )}
            </dd>
          </div>
        )}
      </dl>
      {edit && (
        <p className="field-note">
          Members who can see your profile are shown your LinkedIn address. Your phone number is
          shown only to you and Slice admins, and your email to you and whoever manages members.
        </p>
      )}
    </Card>
  );
}
