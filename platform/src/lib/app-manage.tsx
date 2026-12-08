"use client";
import { useState, type FormEvent } from "react";
import { PRIVATE_NOTE } from "@slice/ui";
import type { AppRole, AppSettings, Command, View } from "../membership/contracts";
import {
  foldersFor,
  knownSkillFolder,
  SKILL_FOLDERS,
  SLICE_FOLDER,
} from "../membership/skill-folders";
import { MOST_USE_CASES, USE_CASES } from "../membership/use-cases";
import {
  addPerson,
  candidates,
  confirmsPublic,
  displayName,
  extraPowers,
  named,
  publicConfirmation,
  removePerson,
  ROLES,
  setPower,
  setRole,
  setUse,
  startingDraft,
  toCommand,
  type Draft,
} from "./app-manage-model";
import type { LauncherApp } from "./apps";
import { publicNote, type PublicRule } from "./member-app-model";

/** Choosing a member to add to a list. Offers only people this person can already see. */
function AddMember({
  label,
  action,
  options,
  add,
}: {
  label: string;
  action: string;
  options: { id: string; label: string }[];
  add: (memberId: string) => void;
}) {
  const [pick, setPick] = useState("");
  return (
    <div className="manage-add">
      <label>
        {label}
        <select value={pick} onChange={(event) => setPick(event.target.value)}>
          <option value="">Choose a member</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="secondary-button"
        onClick={() => {
          if (!pick) return;
          add(pick);
          setPick("");
        }}
      >
        {action}
      </button>
    </div>
  );
}

/**
 * The settings of one app, for its owners: who can open it, and what each named person is on it
 * (a viewer, an editor or an owner). Nothing is saved until Save changes; the server checks the
 * save.
 */
export function AppManage({
  app,
  view,
  settings,
  save,
  busy,
  publicRule = "free",
  publicRequestedBy = null,
}: {
  app: LauncherApp;
  view: View;
  settings: AppSettings;
  save: (command: Command) => void;
  busy: boolean;
  /** What saving as Public does; member apps need a Slice admin's OK once (docs/member-apps.md). */
  publicRule?: PublicRule;
  /** The name of the owner whose request to make it Public is waiting, if any. */
  publicRequestedBy?: string | null;
}) {
  const [draft, setDraft] = useState(() =>
    startingDraft(settings, app, publicRule === "ask" && publicRequestedBy !== null),
  );
  const [confirming, setConfirming] = useState(false);
  const powers = extraPowers(app);
  const isPublic = draft.visibility === "public";
  const steppingDown = !view.me.owner && !draft.managers.includes(view.me.id);
  // An editor changes an app's code, and only an app a member made has code to change on Slice.
  const made = view.apps.some((item) => item.id === app.id && item.member);
  const skill = view.apps.some((item) => item.id === app.id && item.member?.kind === "skill");
  // Only a Slice admin files a skill in the Slice folder or takes it out (docs/skills.md#folders).
  const inSlice = settings.folder === SLICE_FOLDER && !view.me.owner;
  const roles = ROLES.filter((role) => made || role.id !== "editor");
  // By name, so a row keeps its place when its role changes.
  const people = named(draft)
    .map((person) => ({ ...person, name: displayName(view, person.memberId) }))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, "en", { sensitivity: "base" }) ||
        a.memberId.localeCompare(b.memberId),
    );
  const edit = (next: Draft) => {
    setDraft(next);
    setConfirming(false);
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (confirmsPublic(settings, draft, publicRule) && !confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    save(toCommand(draft, skill));
  };
  return (
    <form className="app-manage" onSubmit={submit}>
      <fieldset disabled={busy}>
        <fieldset className="manage-group">
          <legend>Who can open it</legend>
          <label className="check-label">
            <input
              type="radio"
              name="visibility"
              value="public"
              checked={isPublic}
              onChange={() => edit({ ...draft, visibility: "public" })}
            />
            <span>
              <strong>Public</strong>
              <span className="field-note">{publicNote(publicRule, publicRequestedBy)}</span>
            </span>
          </label>
          <label className="check-label">
            <input
              type="radio"
              name="visibility"
              value="private"
              checked={!isPublic}
              onChange={() => edit({ ...draft, visibility: "private" })}
            />
            <span>
              <strong>Private</strong>
              <span className="field-note">Only the people you add below. {PRIVATE_NOTE}</span>
            </span>
          </label>
        </fieldset>
        <div className="manage-group">
          <h3>People</h3>
          <p className="field-note">
            {isPublic
              ? `Everyone can open this app. Add someone here to make them ${made ? "an editor or an owner" : "an owner"}${powers.length ? ", or to give them an extra power" : ""}.`
              : "Only these people can open this app."}
          </p>
          {people.length === 0 ? (
            <p className="field-note">
              No one has been added. Slice&apos;s admins manage this app.
            </p>
          ) : (
            <ul className="manage-list">
              {people.map((person) => (
                <li key={person.memberId}>
                  <span className="manage-name">{person.name}</span>
                  <label className="manage-role">
                    <span className="sr-only">Role for {person.name}</span>
                    <select
                      value={person.role}
                      onChange={(event) =>
                        edit(setRole(draft, person.memberId, event.target.value as AppRole))
                      }
                    >
                      {roles.map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  {/* An owner or editor holds every power, so there is nothing to tick. */}
                  {person.role === "viewer" &&
                    powers.map((power) => (
                      <label className="check-label" key={power.id}>
                        <input
                          type="checkbox"
                          checked={person.powers.includes(power.id)}
                          onChange={(event) =>
                            edit(setPower(draft, person.memberId, power.id, event.target.checked))
                          }
                        />
                        <span>
                          {power.label}
                          <span className="sr-only"> for {person.name}</span>
                        </span>
                      </label>
                    ))}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => edit(removePerson(draft, person.memberId))}
                  >
                    Remove<span className="sr-only"> {person.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <AddMember
            label="Add a person"
            action="Add person"
            options={candidates(
              view,
              people.map((person) => person.memberId),
            )}
            add={(memberId) => edit(addPerson(draft, memberId))}
          />
          <dl className="manage-roles">
            <div>
              <dt>Viewer</dt>
              <dd>Opens the app.</dd>
            </div>
            {made && (
              <div>
                <dt>Editor</dt>
                <dd>
                  Also changes its code and chooses which version is live. An editor can see and
                  change everything the app has saved.
                </dd>
              </div>
            )}
            <div>
              <dt>Owner</dt>
              <dd>
                Also changes these settings
                {made ? ", takes the app offline and deletes it" : ""}. Slice&apos;s admins can do
                this on every app.
              </dd>
            </div>
          </dl>
          {people.length > 0 && draft.managers.length === 0 && (
            <p className="field-note">No owner is listed. Slice&apos;s admins manage this app.</p>
          )}
          {steppingDown && (
            <p className="notice">
              You are not listed as an owner. After you save, you will no longer be able to change
              these settings.
            </p>
          )}
        </div>
        <fieldset className="manage-group">
          <legend>What it is for</legend>
          <p className="field-note">
            Up to three. Everyone who can open it sees these on its card, and can narrow and group
            their apps by them.
          </p>
          <div className="use-picks">
            {USE_CASES.map((item) => {
              const on = (draft.uses ?? []).includes(item.id);
              return (
                <label key={item.id} className="check-label">
                  <input
                    type="checkbox"
                    checked={on}
                    // With three chosen, one has to be taken off before another is added.
                    disabled={!on && (draft.uses ?? []).length >= MOST_USE_CASES}
                    onChange={(event) => edit(setUse(draft, item.id, event.target.checked))}
                  />
                  <span>{item.name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        {skill && (
          <fieldset className="manage-group">
            <legend>Folder</legend>
            <p className="field-note">
              {inSlice
                ? "This skill is in Slice's own folder. Only a Slice admin can move it."
                : "Where the launcher files this skill among the others."}
            </p>
            <div className="manage-add">
              <label>
                <span className="sr-only">Folder</span>
                <select
                  value={draft.folder ?? ""}
                  disabled={inSlice}
                  onChange={(event) =>
                    edit({ ...draft, folder: knownSkillFolder(event.target.value) })
                  }
                >
                  <option value="">None</option>
                  {(inSlice
                    ? SKILL_FOLDERS.filter((item) => item.id === SLICE_FOLDER)
                    : foldersFor(view.me.owner)
                  ).map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>
        )}
        {confirming ? (
          <div className="notice manage-confirm" role="alert">
            <p>{publicConfirmation(app.name, view.counts ?? null)}</p>
            <div className="manage-actions">
              <button className="primary-button" type="submit">
                Open to everyone
              </button>
              <button
                className="secondary-button"
                type="button"
                onClick={() => setConfirming(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button className="primary-button" type="submit">
            {busy ? "Saving…" : "Save changes"}
          </button>
        )}
      </fieldset>
    </form>
  );
}
