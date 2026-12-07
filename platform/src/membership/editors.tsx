"use client";
import { useState } from "react";
import type { FormEvent } from "react";
import type { Command, Level, MemberRecord, View } from "./contracts";
import { organizationRole } from "./access-summary";
import { profileUrl } from "../people/owners";
export type Save = (command: Command) => Promise<void>;
/**
 * Sends several changes one after another, each on top of the last. Answers with the membership's
 * revision once every one is saved, or null when one was refused. `said` replaces the page's
 * usual "Changes saved."; "" leaves the saying to whoever asked.
 */
export type SaveAll = (commands: Command[], said?: string) => Promise<number | null>;
function data(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}
const text = (form: FormData, key: string) => String(form.get(key) ?? "");
function list(form: FormData, key: string) {
  return form.getAll(key).map(String);
}
/** The semesters a person can pick, oldest first, from `from` to `to` inclusive. */
export function semesters(from: number, to: number): string[] {
  const all: string[] = [];
  for (let year = from; year <= to; year += 1)
    for (const term of ["Spring", "Summer", "Fall"]) all.push(`${term} ${year}`);
  return all;
}
/** Skills as typed, one after another with commas between, as a list without blanks. */
export const skillsFrom = (typed: string) =>
  typed
    .split(",")
    .map((skill) => skill.trim())
    .filter(Boolean);

export function SemesterField({
  name,
  label,
  saved,
  from,
  to,
  newestFirst = false,
}: {
  name: string;
  label: string;
  saved: string;
  from: number;
  to: number;
  /** For a semester in the past, so the likeliest ones are at the top of the list. */
  newestFirst?: boolean;
}) {
  const offered = newestFirst ? semesters(from, to).reverse() : semesters(from, to);
  // A semester saved earlier stays selectable after it falls out of the offered years.
  const options = saved && !offered.includes(saved) ? [saved, ...offered] : offered;
  return (
    <label>
      {label}
      <select name={name} defaultValue={saved}>
        <option value="">Not said</option>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

export function PermissionChoices({
  view,
  selected = [],
  name = "permissions",
  disabled = false,
}: {
  view: View;
  selected?: string[];
  name?: string;
  disabled?: boolean;
}) {
  return (
    <div className="permission-list">
      {view.catalog.map((permission) => (
        <label className="check-label" key={permission.id}>
          <input
            type="checkbox"
            name={name}
            value={permission.id}
            defaultChecked={selected.includes(permission.id)}
            disabled={disabled || (!view.me.owner && !view.permissions.includes(permission.id))}
          />
          <span>{permission.label}</span>
        </label>
      ))}
    </div>
  );
}
export function AddMember({ view, save, busy }: { view: View; save: Save; busy: boolean }) {
  return (
    <form
      className="account-card form-stack"
      onSubmit={(event) => {
        const form = data(event);
        void save({
          type: "member.add",
          name: text(form, "name"),
          email: text(form, "email"),
          levelId: text(form, "levelId"),
        });
      }}
    >
      <fieldset disabled={busy}>
        <legend>Add member</legend>
        <label>
          Name
          <input name="name" required maxLength={80} />
        </label>
        <label>
          Email
          <input name="email" type="email" required maxLength={254} />
        </label>
        <label>
          Base access level
          <select name="levelId" required>
            <option value="">Select a level</option>
            {view.levels.map((level) => (
              <option key={level.id} value={level.id}>
                {level.name}
              </option>
            ))}
          </select>
        </label>
        <p className="field-note">
          After adding the member, share the app URL with them. Their access activates when they
          sign in with this email. No invitation email is sent.
        </p>
        <button className="primary-button" type="submit">
          {busy ? "Saving…" : "Add member"}
        </button>
      </fieldset>
    </form>
  );
}
export function MemberEditor({
  view,
  member,
  save,
  busy,
}: {
  view: View;
  member: MemberRecord;
  save: Save;
  busy: boolean;
}) {
  const locked = !view.me.owner && (member.owner || member.id === view.me.id);
  const level = view.levels.find((item) => item.id === member.levelId);
  const effective =
    member.status !== "active"
      ? []
      : member.owner
        ? view.catalog.map((p) => p.id)
        : [...new Set([...(level?.permissions ?? []), ...member.allow])].filter(
            (p) => !member.deny.includes(p),
          );
  return (
    <form
      className="account-card form-stack"
      onSubmit={(event) => {
        const form = data(event);
        void save({
          type: "member.update",
          id: member.id,
          status: text(form, "status") as MemberRecord["status"],
          levelId: text(form, "levelId") || null,
          allow: list(form, "allow"),
          deny: list(form, "deny"),
          owner: view.me.owner ? form.has("owner") : member.owner,
          ...(member.signedIn ? {} : { name: text(form, "name") }),
        });
      }}
    >
      <fieldset disabled={busy || locked}>
        <legend>{member.name || member.email}</legend>
        <p className="field-note">{member.email}</p>
        <p className="member-profile-link">
          <a href={profileUrl(member.id)}>View profile</a>
        </p>
        <p>
          Organization role: <strong>{organizationRole(member, effective)}</strong>
        </p>
        {locked && <p className="notice">A Slice admin must make changes to this member.</p>}
        {!member.signedIn && (
          <label>
            Name
            <input
              name="name"
              defaultValue={member.name}
              required
              maxLength={80}
              aria-describedby="member-name-note"
            />
            <span className="field-note" id="member-name-note">
              Shown to other members until this person signs in. After that their name is theirs to
              change.
            </span>
          </label>
        )}
        <label>
          Status
          <select name="status" defaultValue={member.status}>
            <option value="pending">Pending approval</option>
            {member.signedIn ? (
              <option value="active">Active</option>
            ) : (
              <option value="invited">Invited</option>
            )}
            <option value="suspended">Suspended</option>
          </select>
        </label>
        <label>
          Base access level
          <select name="levelId" defaultValue={member.levelId ?? ""}>
            <option value="">No level assigned</option>
            {view.levels.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        {view.me.owner && (
          <label className="check-label">
            <input type="checkbox" name="owner" defaultChecked={member.owner} />
            <span>Slice admin</span>
          </label>
        )}
        {member.owner ? (
          <p className="field-note">
            Slice admins have full access, and manage every app. The base level and individual
            overrides do not limit an active admin. At least one active admin must remain.
          </p>
        ) : (
          <>
            <h3>Individual permissions</h3>
            <p className="field-note">
              Allow adds to the access level. Revoke overrides the level and individual allows.
            </p>
            <h4>Allow</h4>
            <PermissionChoices view={view} selected={member.allow} name="allow" />
            <h4>Revoke</h4>
            <PermissionChoices view={view} selected={member.deny} name="deny" />
          </>
        )}
        <button className="primary-button" type="submit">
          {busy ? "Saving…" : "Save access"}
        </button>
      </fieldset>
      <section className="effective-access">
        <h3>Current effective access</h3>
        <p className="field-note">Reflects the last saved changes.</p>
        {effective.length ? (
          <ul>
            {effective.map((p) => (
              <li key={p}>{view.catalog.find((item) => item.id === p)?.label ?? p}</li>
            ))}
          </ul>
        ) : (
          <p>No permissions.</p>
        )}
      </section>
      {!locked && member.id !== view.me.id && (
        <RemoveMember member={member} save={save} busy={busy} />
      )}
    </form>
  );
}
function RemoveMember({ member, save, busy }: { member: MemberRecord; save: Save; busy: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const who = member.name || member.email;
  return (
    <section className="remove-member">
      <h3>Remove member</h3>
      <p className="field-note">
        Removing deletes this person&apos;s record and signs them out. They can ask to join again.
        To keep someone out, set their status to Suspended instead.
      </p>
      {confirming ? (
        <div className="remove-member-actions">
          <button
            className="secondary-button danger-button"
            type="button"
            disabled={busy}
            onClick={() => void save({ type: "member.remove", id: member.id })}
          >
            {busy ? "Removing…" : `Yes, remove ${who}`}
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => setConfirming(false)}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={() => setConfirming(true)}
        >
          Remove member
        </button>
      )}
    </section>
  );
}
export function LevelEditor({
  view,
  level,
  save,
  busy,
}: {
  view: View;
  level?: Level;
  save: Save;
  busy: boolean;
}) {
  const locked = !view.me.owner && level?.id === view.me.levelId;
  return (
    <form
      className="account-card form-stack"
      onSubmit={(event) => {
        const form = data(event);
        void save({
          type: "level.save",
          ...(level ? { id: level.id } : {}),
          name: text(form, "name"),
          permissions: list(form, "permissions"),
        });
      }}
    >
      <fieldset disabled={busy || locked}>
        <legend>{level ? "Edit access level" : "Create access level"}</legend>
        {locked && <p className="notice">A Slice admin must change your assigned access level.</p>}
        <label>
          Name
          <input name="name" defaultValue={level?.name ?? ""} required maxLength={80} />
        </label>
        <h3>Permissions</h3>
        <PermissionChoices view={view} selected={level?.permissions} />
        {level && (
          <p className="field-note">
            Saving changes updates access for everyone assigned to this level.
          </p>
        )}
        <button className="primary-button" type="submit">
          {busy ? "Saving…" : level ? "Save access level" : "Create access level"}
        </button>
      </fieldset>
    </form>
  );
}
