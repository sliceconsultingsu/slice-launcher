"use client";
// A person's own profile: who they are on one card, and a card for each part of what they say
// about themselves, each changed in its own pop-up. Every pop-up saves the whole profile with the
// one part changed, so the server keeps a single rule for what a profile is
// (src/membership/contracts.ts) and nothing here decides what is allowed.
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { AppDialog } from "../lib/app-dialog";
import {
  AboutCard,
  ExperienceCard,
  GoodAtCard,
  PENCIL,
  ReachCard,
  StudiesCard,
  type EditPart,
} from "../people/about-cards";
import { Avatar } from "../people/avatar";
import { profileUrl } from "../people/owners";
import { PhotoPicker } from "../people/photo-picker";
import { organizationRole } from "./access-summary";
import {
  ABOUT_LENGTH,
  CLASS_YEARS,
  EXPERIENCE_KINDS,
  EXPERIENCE_LIMIT,
  linkedinAddress,
} from "./contracts";
import type { Experience, MemberDetails, View } from "./contracts";
import { SemesterField, skillsFrom } from "./editors";
import type { SaveAll } from "./editors";
import { BLANK_DETAILS, inProfileOrder, profileParts } from "./profile-facts";
import { HistoryAtSlice } from "./roster";
import { assignedRole } from "./semester";

export type Editing =
  | null
  | { part: "identity" | "about" | "studies" | "skills" | "reach" }
  | { part: "experience"; at: number | "new" };

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const text = (form: FormData, key: string) => String(form.get(key) ?? "");
/** The month chosen in a pair of lists named `name`Month and `name`Year, or "" with either blank. */
export function monthFrom(form: FormData, name: string): string {
  const month = text(form, `${name}Month`);
  const year = text(form, `${name}Year`);
  return month && year ? `${year}-${month}` : "";
}

const endOf = (form: HTMLFormElement) =>
  form.querySelector('select[name="endMonth"]') as HTMLSelectElement | null;

/** A month and a year as two lists, which every browser shows the same way. */
function MonthField({
  name,
  label,
  saved,
  blank,
  thisYear,
}: {
  name: string;
  label: string;
  saved: string;
  /** What the lists say when no month is chosen; left out when one is needed. */
  blank?: string;
  thisYear: number;
}) {
  const [month, setMonth] = useState(saved.slice(5, 7));
  const offered = Array.from({ length: 22 }, (_, back) => String(thisYear + 1 - back));
  const savedYear = saved.slice(0, 4);
  const years = savedYear && !offered.includes(savedYear) ? [savedYear, ...offered] : offered;
  return (
    <fieldset className="month-field">
      <legend>{label}</legend>
      <div className="month-pair">
        <select
          name={`${name}Month`}
          aria-label={`${label}, month`}
          value={month}
          onChange={(event) => setMonth(event.target.value)}
          required={!blank}
        >
          <option value="">{blank ?? "Month"}</option>
          {MONTHS.map((month, at) => (
            <option key={month} value={String(at + 1).padStart(2, "0")}>
              {month}
            </option>
          ))}
        </select>
        <select
          name={`${name}Year`}
          aria-label={`${label}, year`}
          defaultValue={savedYear}
          // With no month chosen the year says nothing, so it is only needed beside a month.
          required={!blank || Boolean(month)}
        >
          <option value="">Year</option>
          {years.map((year) => (
            <option key={year}>{year}</option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

/** The words under a pop-up's fields while a save was refused, and its save button. */
function Foot({
  busy,
  problem,
  children,
}: {
  busy: boolean;
  problem: string;
  children?: ReactNode;
}) {
  return (
    <>
      {problem && (
        <p className="notice error-notice" role="alert">
          {problem}
        </p>
      )}
      <div className="dialog-actions">
        <button className="primary-button" type="submit" disabled={busy}>
          Save
        </button>
        {children}
      </div>
    </>
  );
}

export function OwnProfile({
  view,
  saveAll,
  busy,
  problem,
  onPhoto,
  thisYear = new Date().getFullYear(),
  startAt = null,
}: {
  view: View;
  saveAll: SaveAll;
  busy: boolean;
  /** Why the last save was refused, to say inside the pop-up it came from; "" when it was not. */
  problem: string;
  /** Called after the person's picture changed. */
  onPhoto: () => void;
  /** The year the lists of semesters and months are built around. */
  thisYear?: number;
  /** A pop-up to begin with open, so each one can be tested without a browser. */
  startAt?: Editing;
}) {
  const [editing, setEditing] = useState<Editing>(startAt);
  // Only a save made from the open pop-up is this pop-up's problem to show.
  const [tried, setTried] = useState(false);
  const me = view.me;
  const said: MemberDetails = me.details ?? BLANK_DETAILS;
  const jobs = said.experience ?? [];
  const assigned = assignedRole(me.positions, view.firm.semester);
  const locked = me.status === "suspended";
  const parts = profileParts(me.details);
  const filled = parts.filter((part) => part.filled).length;
  const missing = parts.filter((part) => !part.filled).map((part) => part.name);

  const open = (next: Editing) => {
    setTried(false);
    setEditing(next);
  };
  const edit: EditPart | undefined = locked
    ? undefined
    : (part, at) => open(part === "experience" ? { part, at: at ?? "new" } : { part });
  /** Saves the profile with some of it changed, and closes the pop-up once it is saved. */
  const send = async (
    event: FormEvent<HTMLFormElement>,
    change: (form: FormData) => {
      name?: string;
      title?: string;
      details?: Partial<MemberDetails>;
    },
  ) => {
    event.preventDefault();
    const dialog = event.currentTarget.closest("dialog");
    const changed = change(new FormData(event.currentTarget));
    setTried(true);
    const saved = await saveAll(
      [
        {
          type: "profile.update",
          name: changed.name ?? me.name,
          title: changed.title ?? me.title,
          details: { ...said, ...changed.details },
        },
      ],
      "Profile saved.",
    );
    // The browser hands focus back to the button that opened the pop-up.
    if (saved !== null) dialog?.close();
  };
  const shown = tried ? problem : "";
  const job = editing?.part === "experience" && editing.at !== "new" ? jobs[editing.at] : undefined;

  return (
    <div className="profile-grid">
      <div className="profile-side">
        <aside className="account-card profile-summary">
          <Avatar className="profile-avatar" name={me.name} photo={me.photo} size={72} />
          {!locked && <PhotoPicker hasPhoto={Boolean(me.photo)} onChanged={onPhoto} />}
          <div className="fact-head">
            <h2>{me.name || "Your profile"}</h2>
            {!locked && (
              <button
                className="round-button"
                type="button"
                aria-label="Edit name and role"
                title="Edit name and role"
                onClick={() => open({ part: "identity" })}
              >
                {PENCIL}
              </button>
            )}
          </div>
          <p>{assigned || me.title || "Slice Consulting"}</p>
          <div className="profile-badges">
            <strong aria-label="Your organization role">
              {organizationRole(me, view.permissions)}
            </strong>
            <span className={`status-badge status-${me.status}`}>
              {me.status === "pending" ? "Pending approval" : me.status}
            </span>
          </div>
          {said.joinedSemester && (
            <p className="field-note">Joined Slice in {said.joinedSemester}</p>
          )}
          <div className="profile-meter">
            <progress
              max={parts.length}
              value={filled}
              aria-label="How much of your profile is filled in"
            />
            <p className="field-note">
              {filled} of {parts.length} parts filled in
              {missing.length > 0 ? `. Still to add: ${missing.join(", ")}.` : "."}
            </p>
          </div>
          <p className="field-note">
            Members who can see your profile are shown everything on this page except your phone
            number. <a href={profileUrl(me.id)}>See your page</a>
          </p>
        </aside>
        <HistoryAtSlice view={view} />
      </div>
      <div className="profile-sections">
        <AboutCard details={said} edit={edit} />
        <ExperienceCard details={said} edit={edit} />
        <StudiesCard details={said} edit={edit} />
        <GoodAtCard details={said} edit={edit} />
        <ReachCard details={said} email={me.email} edit={edit} />
      </div>

      {editing?.part === "identity" && (
        <AppDialog title="Name and role" onClose={() => setEditing(null)}>
          <form
            className="form-stack profile-form"
            onSubmit={(event) =>
              void send(event, (form) => ({
                name: text(form, "name"),
                title: text(form, "title"),
                details: { joinedSemester: text(form, "joinedSemester") },
              }))
            }
          >
            <label>
              Name
              <input
                name="name"
                autoComplete="name"
                defaultValue={me.name}
                required
                maxLength={80}
              />
            </label>
            {assigned ? (
              <label>
                Role
                <input value={assigned} readOnly aria-describedby="role-note" />
                {/* What they wrote before Slice assigned a position is kept as it was. */}
                <input type="hidden" name="title" value={me.title} />
              </label>
            ) : (
              <label>
                Role
                <input
                  name="title"
                  autoComplete="organization-title"
                  defaultValue={me.title}
                  maxLength={100}
                  aria-describedby="role-note"
                />
              </label>
            )}
            <p className="field-note" id="role-note">
              {assigned
                ? `Your position for ${view.firm.semester}, assigned by a Slice admin. It does not change your permissions.`
                : "Your role at the firm, such as Project manager. It does not change your permissions."}
            </p>
            <SemesterField
              name="joinedSemester"
              label="Semester you joined the firm"
              saved={said.joinedSemester}
              from={thisYear - 6}
              to={thisYear}
              newestFirst
            />
            <Foot busy={busy} problem={shown} />
          </form>
        </AppDialog>
      )}

      {editing?.part === "about" && (
        <AppDialog title="About" onClose={() => setEditing(null)}>
          <form
            className="form-stack profile-form"
            onSubmit={(event) =>
              void send(event, (form) => ({ details: { about: text(form, "about").trim() } }))
            }
          >
            <label>
              About you
              <textarea
                name="about"
                rows={7}
                maxLength={ABOUT_LENGTH}
                defaultValue={said.about ?? ""}
                aria-describedby="about-note"
              />
            </label>
            <p className="field-note" id="about-note">
              Up to {ABOUT_LENGTH} characters. Members who can see your profile are shown this.
            </p>
            <Foot busy={busy} problem={shown} />
          </form>
        </AppDialog>
      )}

      {editing?.part === "studies" && (
        <AppDialog title="Studies" onClose={() => setEditing(null)}>
          <form
            className="form-stack profile-form"
            onSubmit={(event) =>
              void send(event, (form) => ({
                details: {
                  university: text(form, "university"),
                  school: text(form, "school"),
                  major: text(form, "major"),
                  year: text(form, "year") as MemberDetails["year"],
                  graduationSemester: text(form, "graduationSemester"),
                },
              }))
            }
          >
            <label>
              University
              <input name="university" defaultValue={said.university} maxLength={120} />
            </label>
            <label>
              School
              <input name="school" defaultValue={said.school} maxLength={120} />
            </label>
            <label>
              Major
              <input name="major" defaultValue={said.major} maxLength={120} />
            </label>
            <div className="field-pair">
              <label>
                Year
                <select name="year" defaultValue={said.year}>
                  <option value="">Not said</option>
                  {CLASS_YEARS.map((year) => (
                    <option key={year}>{year}</option>
                  ))}
                </select>
              </label>
              <SemesterField
                name="graduationSemester"
                label="Graduation semester"
                saved={said.graduationSemester}
                from={thisYear - 1}
                to={thisYear + 6}
              />
            </div>
            <Foot busy={busy} problem={shown} />
          </form>
        </AppDialog>
      )}

      {editing?.part === "skills" && (
        <AppDialog title="Good at" onClose={() => setEditing(null)}>
          <form
            className="form-stack profile-form"
            onSubmit={(event) =>
              void send(event, (form) => ({
                details: { skills: skillsFrom(text(form, "skills")) },
              }))
            }
          >
            <label>
              What you are good at, with commas between
              <input
                name="skills"
                defaultValue={said.skills.join(", ")}
                maxLength={900}
                aria-describedby="skills-note"
                onInput={(event) => {
                  const typed = skillsFrom(event.currentTarget.value);
                  event.currentTarget.setCustomValidity(
                    typed.length > 20
                      ? "Keep it to 20."
                      : typed.some((skill) => skill.length > 40)
                        ? "Keep each one to 40 characters."
                        : "",
                  );
                }}
              />
            </label>
            <p className="field-note" id="skills-note">
              Up to 20, such as financial modeling, Excel or interviewing. These are yours to say;
              they are not AI skills.
            </p>
            <Foot busy={busy} problem={shown} />
          </form>
        </AppDialog>
      )}

      {editing?.part === "reach" && (
        <AppDialog title="How to reach you" onClose={() => setEditing(null)}>
          <form
            className="form-stack profile-form"
            onSubmit={(event) =>
              void send(event, (form) => ({
                details: { phone: text(form, "phone"), linkedin: text(form, "linkedin").trim() },
              }))
            }
          >
            <label>
              Email
              <input value={me.email} readOnly aria-describedby="email-note" />
            </label>
            <p className="field-note" id="email-note">
              Your email is verified through sign-in. Contact an administrator to change it.
            </p>
            <label>
              Phone
              <input
                name="phone"
                type="tel"
                autoComplete="tel"
                defaultValue={said.phone}
                maxLength={40}
                pattern="[0-9+().\- ]*"
                title="Digits, spaces and + ( ) . - only"
                aria-describedby="phone-note"
              />
            </label>
            <p className="field-note" id="phone-note">
              Shown only to you and Slice admins.
            </p>
            <label>
              LinkedIn
              <input
                name="linkedin"
                inputMode="url"
                autoComplete="url"
                defaultValue={said.linkedin ?? ""}
                maxLength={200}
                placeholder="linkedin.com/in/your-name"
                aria-describedby="linkedin-note"
                onInput={(event) => {
                  const typed = event.currentTarget.value.trim();
                  event.currentTarget.setCustomValidity(
                    !typed || linkedinAddress(typed)
                      ? ""
                      : "Give a LinkedIn address, such as linkedin.com/in/your-name",
                  );
                }}
              />
            </label>
            <p className="field-note" id="linkedin-note">
              Members who can see your profile are shown this.
            </p>
            <Foot busy={busy} problem={shown} />
          </form>
        </AppDialog>
      )}

      {editing?.part === "experience" && (
        <AppDialog
          title={job ? "Edit experience" : "Add experience"}
          onClose={() => setEditing(null)}
        >
          <form
            className="form-stack profile-form"
            onChange={(event) => endOf(event.currentTarget)?.setCustomValidity("")}
            onSubmit={(event) => {
              const removing =
                (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "remove";
              const typed = new FormData(event.currentTarget);
              const ends = monthFrom(typed, "end");
              if (!removing && ends && ends < monthFrom(typed, "start")) {
                event.preventDefault();
                endOf(event.currentTarget)?.setCustomValidity("This ends before it starts.");
                endOf(event.currentTarget)?.reportValidity();
                return;
              }
              void send(event, (form) => {
                const others = jobs.filter((_, at) => at !== editing.at);
                if (removing) return { details: { experience: others } };
                // Saved from the page, so it is no longer only what their AI wrote.
                const entry: Experience = {
                  title: text(form, "title").trim(),
                  employer: text(form, "employer").trim(),
                  kind: text(form, "kind") as Experience["kind"],
                  startMonth: monthFrom(form, "start"),
                  endMonth: monthFrom(form, "end"),
                  city: text(form, "city").trim(),
                  summary: text(form, "summary").trim(),
                };
                return { details: { experience: inProfileOrder([...others, entry]) } };
              });
            }}
          >
            {job?.fromAi && (
              <p className="notice">Your AI added this. Check it, change what is wrong and save.</p>
            )}
            <label>
              Title
              <input
                name="title"
                defaultValue={job?.title ?? ""}
                required
                maxLength={120}
                placeholder="Such as Summer analyst"
              />
            </label>
            <label>
              Where
              <input
                name="employer"
                autoComplete="organization"
                defaultValue={job?.employer ?? ""}
                required
                maxLength={120}
                placeholder="The employer or organization"
              />
            </label>
            <label>
              Kind
              <select name="kind" defaultValue={job?.kind ?? EXPERIENCE_KINDS[0]}>
                {EXPERIENCE_KINDS.map((kind) => (
                  <option key={kind}>{kind}</option>
                ))}
              </select>
            </label>
            <div className="field-pair">
              <MonthField
                name="start"
                label="Started"
                saved={job?.startMonth ?? ""}
                thisYear={thisYear}
              />
              <MonthField
                name="end"
                label="Ended"
                saved={job?.endMonth ?? ""}
                blank="Still there"
                thisYear={thisYear}
              />
            </div>
            <label>
              City
              <input name="city" defaultValue={job?.city ?? ""} maxLength={80} />
            </label>
            <label>
              What you did
              <textarea
                name="summary"
                rows={4}
                maxLength={ABOUT_LENGTH}
                defaultValue={job?.summary ?? ""}
              />
            </label>
            {!job && jobs.length >= EXPERIENCE_LIMIT && (
              <p className="notice">
                A profile holds up to {EXPERIENCE_LIMIT} entries. Remove one to add another.
              </p>
            )}
            <Foot busy={busy || (!job && jobs.length >= EXPERIENCE_LIMIT)} problem={shown}>
              {job && (
                <button
                  className="secondary-button danger-button"
                  type="submit"
                  value="remove"
                  formNoValidate
                  disabled={busy}
                >
                  Remove
                </button>
              )}
            </Foot>
          </form>
        </AppDialog>
      )}
    </div>
  );
}
