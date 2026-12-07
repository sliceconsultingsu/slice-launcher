"use client";
import { useCallback, useEffect, useState } from "react";
import { SignInCard } from "./sign-in-card";
import type { Audit, Command, OwnAction, View } from "./contracts";
import { AddMember, LevelEditor, MemberEditor, ProfileEditor } from "./editors";
import { organizationRole } from "./access-summary";
import { rememberMe } from "./me";
import { Overview, type ActivityLoad } from "./overview";
import {
  ACCOUNT_SCREENS,
  accountScreenForHash,
  AREAS,
  movedFromAccount,
  sectionForHash,
  sectionsFor,
  SECTIONS,
  type AccountScreen,
  type Area,
  type Section,
} from "./places";
import { Avatar } from "../people/avatar";
import { profileUrl } from "../people/owners";
import { PhotoPicker } from "../people/photo-picker";
import { HistoryAtSlice, Roster } from "./roster";
import type { AppUse } from "../usage/usage";
import { assignedRole } from "./semester";

/** The part of the account page where a person changes what they said about themselves. */
async function readResponse(response: Response) {
  const body = (await response.json()) as { error?: string } & Partial<View>;
  if (!response.ok) throw new Error(body.error ?? "Unable to load membership.");
  return body;
}
/**
 * One of the three pages made of the membership screens (src/membership/places.ts): a person's own
 * account, the firm's Organization, or the Platform screens for whoever runs Slice OS. Each reads
 * the same membership view, and the server alone decides what that view holds.
 */
export function MembershipWorkspace({ area = "account" }: { area?: Area }) {
  const [view, setView] = useState<View | null>(null);
  const [enroll, setEnroll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [section, setSection] = useState<Section | null>(null);
  /** Which of the account's two screens is shown. */
  const [mine, setMine] = useState<AccountScreen>("overview");
  /** The page this is when it is not a person's own account. */
  const place = area === "account" ? null : AREAS[area];
  const [activity, setActivity] = useState<ActivityLoad>({ kind: "loading" });
  const [selected, setSelected] = useState("");
  const [search, setSearch] = useState("");
  const [history, setHistory] = useState<Audit[]>([]);
  const [olderHistory, setOlderHistory] = useState<string | null>(null);
  const [profileEdits, setProfileEdits] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/membership", { cache: "no-store", redirect: "error" });
      const result = (await readResponse(response)) as View & { needsEnrollment?: boolean };
      setEnroll(Boolean(result.needsEnrollment));
      setView(result.me ? result : null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load membership.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // A link can name the screen it wants; the page opens on its first screen otherwise. An address
  // of the old account page, where these screens were tabs, leads to where the screen is now.
  useEffect(() => {
    const readHash = () => {
      const moved = area === "account" ? movedFromAccount(window.location.hash) : null;
      if (moved) window.location.replace(moved);
      else {
        setSection(sectionForHash(area, window.location.hash));
        setMine(accountScreenForHash(window.location.hash));
      }
    };
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, [area]);
  // The side bar draws the person's name, picture and links from the same facts; it is told what
  // this page reads, so approving someone or changing a picture shows there without a reload.
  useEffect(() => {
    if (view)
      rememberMe({
        name: view.me.name,
        photo: view.me.photo ?? undefined,
        permissions: view.permissions,
        apps: view.apps,
        appHost: view.appHost,
      });
  }, [view]);
  const revision = view?.revision;
  // The person's own recent actions, read again after each change they save here.
  useEffect(() => {
    if (revision === undefined) return;
    let current = true;
    fetch("/api/membership?view=mine", { cache: "no-store", redirect: "error" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Unable to load activity.");
        return (await response.json()) as { activity: OwnAction[]; usage?: AppUse[] };
      })
      .then(
        (mine) =>
          current && setActivity({ kind: "ready", items: mine.activity, usage: mine.usage ?? [] }),
        () => current && setActivity({ kind: "error" }),
      );
    return () => {
      current = false;
    };
  }, [revision]);
  /**
   * Sends changes one after another, each on top of the one before. Answers with the revision
   * the membership is at once every one is saved, or null when one was refused.
   */
  const saveAll = async (commands: (Command | { type: "join" })[], said?: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    let revision = view?.revision;
    let saved = 0;
    try {
      for (const command of commands) {
        const response = await fetch("/api/membership", {
          method: "POST",
          cache: "no-store",
          redirect: "error",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ revision, command }),
        });
        const result = (await readResponse(response)) as View;
        revision = result.revision;
        saved += 1;
        setView(result);
        setEnroll(false);
      }
      setNotice(said ?? (commands[0]?.type === "join" ? "Profile created." : "Changes saved."));
      return revision ?? null;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unable to save changes.";
      // A move is two changes. When the second is refused the first has still been made.
      setError(
        saved > 0
          ? `${message} Only part of the change was saved; the page shows what is recorded.`
          : message,
      );
      return null;
    } finally {
      setBusy(false);
    }
  };
  const save = async (command: Command | { type: "join" }) => {
    await saveAll([command]);
  };
  /** Loads a page of activity: the newest entries, or the ones after `before`. */
  const loadHistory = async (includeProfileEdits: boolean, before?: string) => {
    setBusy(true);
    setError("");
    try {
      const query = new URLSearchParams({ view: "history" });
      if (includeProfileEdits) query.set("profileEdits", "1");
      if (before) query.set("before", before);
      const response = await fetch(`/api/membership?${query}`, {
        cache: "no-store",
        redirect: "error",
      });
      const result = (await readResponse(response)) as unknown as {
        history: Audit[];
        next: string | null;
      };
      setHistory((shown) => (before ? [...shown, ...result.history] : result.history));
      setOlderHistory(result.next);
    } catch (e) {
      if (!before) setHistory([]);
      setOlderHistory(null);
      setError(e instanceof Error ? e.message : "Unable to load history.");
    } finally {
      setBusy(false);
    }
  };
  const showSection = (next: Section) => {
    setSection(next);
    window.history.replaceState(null, "", SECTIONS[next].hash);
    setSelected("");
    setSearch("");
    setNotice("");
    setError("");
  };
  const showMine = (next: AccountScreen) => {
    setMine(next);
    const { pathname, search } = window.location;
    window.history.replaceState(null, "", pathname + search + ACCOUNT_SCREENS[next].hash);
    setNotice("");
    setError("");
  };
  const can = (permission: string) => view?.permissions.includes(permission) ?? false;
  // The screens of this page the person is shown. The one drawn is the one asked for when they
  // are shown it, and the page's first otherwise.
  const sections = view ? sectionsFor(area, view.permissions) : [];
  const active = section && sections.includes(section) ? section : (sections[0] ?? null);
  const showsHistory = active === "history";
  useEffect(() => {
    if (showsHistory) void loadHistory(profileEdits);
    // The log is read each time its screen is opened; ticking the box reads it again itself.
  }, [showsHistory]);
  const members =
    view?.members.filter((member) =>
      `${member.name} ${member.title} ${"email" in member ? member.email : ""}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    ) ?? [];
  const person = view?.members.find((member) => member.id === selected);
  return (
    <>
      <div className="account-heading">
        <div>
          <p className="eyebrow">Slice Consulting</p>
          <h1>{place?.title ?? "Your account"}</h1>
        </div>
        {view && (
          <div className="account-heading-actions">
            <button
              className="secondary-button"
              onClick={() => void load()}
              disabled={busy || loading}
            >
              Refresh
            </button>
            {!place && (
              <form method="post" action="/api/auth/logout">
                <button type="submit" className="text-button">
                  Sign out
                </button>
                <button type="submit" name="everywhere" value="1" className="text-button">
                  Sign out everywhere
                </button>
              </form>
            )}
          </div>
        )}
      </div>
      {error && (
        <div className="notice error-notice" role="alert">
          {error}{" "}
          {view && (
            <button className="text-button" onClick={() => void load()} disabled={busy}>
              Reload latest changes
            </button>
          )}
        </div>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {loading && (
        <p role="status">{place ? `Loading ${place.title}…` : "Loading your account…"}</p>
      )}
      {!loading && !view && !enroll && (
        <SignInCard
          error={
            typeof window === "undefined"
              ? null
              : new URLSearchParams(window.location.search).get("sign_in_error")
          }
        />
      )}
      {!loading && enroll && place && (
        <p className="notice">
          <a href="/account">Create your member profile</a> first.
        </p>
      )}
      {!loading && enroll && !place && (
        <section className="account-card sign-in-card">
          <h2>Create your member profile</h2>
          <p>
            Your verified email will be linked to your profile. An administrator will review your
            access.
          </p>
          <button
            className="primary-button"
            disabled={busy}
            onClick={() => void save({ type: "join" })}
          >
            {busy ? "Creating…" : "Continue"}
          </button>
        </section>
      )}
      {view && (
        <>
          {place && sections.length > 1 && (
            <nav className="account-tabs" aria-label={`${place.title} sections`}>
              {sections.map((id) => (
                <button
                  key={id}
                  aria-current={active === id ? "page" : undefined}
                  disabled={busy}
                  onClick={() => showSection(id)}
                >
                  {SECTIONS[id].label}
                </button>
              ))}
            </nav>
          )}
          {!place && (
            <nav className="account-tabs" aria-label="Account sections">
              {(Object.keys(ACCOUNT_SCREENS) as AccountScreen[]).map((id) => (
                <button
                  key={id}
                  aria-current={mine === id ? "page" : undefined}
                  disabled={busy}
                  onClick={() => showMine(id)}
                >
                  {ACCOUNT_SCREENS[id].label}
                </button>
              ))}
            </nav>
          )}
          {place && sections.length === 0 && (
            <section className="account-card selection-hint">
              <h2>Nothing here is open to you</h2>
              <p>Your access does not include {place.title}. Ask a Slice admin if it should.</p>
              <a className="primary-button" href="/">
                Back to Applications
              </a>
            </section>
          )}
          {view.me.status === "pending" && (
            <p className="notice">
              Your profile is ready. An administrator needs to approve your membership and assign an
              access level.
            </p>
          )}
          {view.me.status === "suspended" && (
            <p className="notice">Your access has been suspended. Contact a Slice admin.</p>
          )}
          {!place && mine === "overview" && (
            <Overview
              view={view}
              activity={activity}
              editHref={ACCOUNT_SCREENS.profile.hash}
              rosterHref={
                SECTIONS.roster.shown(view.permissions)
                  ? `${AREAS.organization.href}${SECTIONS.roster.hash}`
                  : undefined
              }
            />
          )}
          {!place && mine === "profile" && (
            <div className="profile-grid">
              <div className="profile-side">
                <aside className="account-card profile-summary">
                  <Avatar
                    className="profile-avatar"
                    name={view.me.name}
                    photo={view.me.photo}
                    size={64}
                  />
                  {view.me.status !== "suspended" && (
                    <PhotoPicker hasPhoto={Boolean(view.me.photo)} onChanged={load} />
                  )}
                  <h2>{view.me.name || "Your profile"}</h2>
                  <p>
                    {assignedRole(view.me.positions, view.firm.semester) ||
                      view.me.title ||
                      "Slice Consulting"}
                  </p>
                  <strong aria-label="Your organization role">
                    {organizationRole(view.me, view.permissions)}
                  </strong>
                  <span className={`status-badge status-${view.me.status}`}>
                    {view.me.status === "pending" ? "Pending approval" : view.me.status}
                  </span>
                  <p className="field-note">
                    {view.me.owner && view.me.status === "active"
                      ? "As a Slice admin, you have full access, regardless of your base access level."
                      : "Your access comes from your assigned level and any individual permissions."}
                  </p>
                </aside>
                <HistoryAtSlice view={view} />
              </div>
              <ProfileEditor key={view.revision} view={view} save={save} busy={busy} />
            </div>
          )}
          {active === "roster" && <Roster view={view} saveAll={saveAll} busy={busy} />}
          {active === "members" && (
            <>
              <div className="section-toolbar">
                <label className="search-label">
                  <span className="sr-only">Search members</span>
                  <input
                    type="search"
                    placeholder="Search members"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                {can("members.manage") && (
                  <button
                    className="primary-button"
                    disabled={busy}
                    onClick={() => setSelected("new")}
                  >
                    Add member
                  </button>
                )}
              </div>
              <div className={can("members.manage") ? "management-grid" : "directory-grid"}>
                <section className="account-card member-list" aria-label="Organization members">
                  {members.length === 0 && <p>No members found.</p>}
                  {members.map((member) => {
                    const details = (
                      <>
                        <Avatar
                          className="member-avatar"
                          name={member.name}
                          photo={member.photo}
                          size={34}
                        />
                        <span className="member-copy">
                          <strong>{member.name || "Member"}</strong>
                          <small>
                            {"email" in member ? member.email : member.title || member.levelName}
                          </small>
                        </span>
                        {"status" in member && (
                          <span className={`status-badge status-${member.status}`}>
                            {member.status}
                          </span>
                        )}
                      </>
                    );
                    return can("members.manage") ? (
                      <button
                        className="member-row"
                        key={member.id}
                        aria-pressed={selected === member.id}
                        disabled={busy}
                        onClick={() => setSelected(member.id)}
                      >
                        {details}
                      </button>
                    ) : (
                      // Someone who only reads the directory opens a person's profile from it.
                      <a className="member-row" key={member.id} href={profileUrl(member.id)}>
                        {details}
                      </a>
                    );
                  })}
                </section>
                {can("members.manage") &&
                  (selected === "new" ? (
                    <AddMember key={`new-${view.revision}`} view={view} save={save} busy={busy} />
                  ) : person && "email" in person ? (
                    <MemberEditor
                      key={`${person.id}-${view.revision}`}
                      view={view}
                      member={person}
                      save={save}
                      busy={busy}
                    />
                  ) : (
                    <div className="account-card selection-hint">
                      Select a member to manage their access.
                    </div>
                  ))}
              </div>
            </>
          )}
          {active === "levels" && (
            <>
              <div className="section-toolbar">
                <p>Set the permissions members share.</p>
                <button
                  className="primary-button"
                  disabled={busy}
                  onClick={() => setSelected("new")}
                >
                  Create access level
                </button>
              </div>
              <div className="management-grid">
                <section className="account-card member-list" aria-label="Access levels">
                  {view.levels.map((level) => (
                    <button
                      className="member-row"
                      key={level.id}
                      aria-pressed={selected === level.id}
                      disabled={busy}
                      onClick={() => setSelected(level.id)}
                    >
                      <span className="member-copy">
                        <strong>{level.name}</strong>
                        <small>{level.permissions.length} permissions</small>
                      </span>
                    </button>
                  ))}
                </section>
                {selected ? (
                  <LevelEditor
                    key={`${selected}-${view.revision}`}
                    view={view}
                    level={view.levels.find((level) => level.id === selected)}
                    save={save}
                    busy={busy}
                  />
                ) : (
                  <div className="account-card selection-hint">
                    Select an access level to edit its permissions.
                  </div>
                )}
              </div>
            </>
          )}
          {active === "history" && (
            <section className="account-card activity-list">
              <h2>Recent activity</h2>
              <p className="field-note">
                Membership changes, newest first, 50 at a time. People&apos;s edits to their own
                profile are left out unless you include them.
              </p>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={profileEdits}
                  disabled={busy}
                  onChange={(event) => {
                    setProfileEdits(event.target.checked);
                    void loadHistory(event.target.checked);
                  }}
                />
                <span>Include profile edits</span>
              </label>
              {busy && history.length === 0 ? (
                <p role="status">Loading activity…</p>
              ) : history.length === 0 ? (
                <p>No activity to display.</p>
              ) : (
                <ol>
                  {history.map((item) => (
                    <li key={item.id}>
                      <div>
                        <strong>{item.action.replaceAll(".", " ")}</strong>
                        <time dateTime={item.at}>{new Date(item.at).toLocaleString()}</time>
                      </div>
                      <p className="field-note">
                        By{" "}
                        {view.members.find((member) => member.id === item.actorId)?.name ??
                          "Member"}{" "}
                        ·{" "}
                        {view.members.find((member) => member.id === item.targetId)?.name ??
                          view.levels.find((level) => level.id === item.targetId)?.name ??
                          view.firm.projects.find((project) => project.id === item.targetId)
                            ?.client ??
                          item.targetId}
                      </p>
                      <details>
                        <summary>View change</summary>
                        <pre>
                          {JSON.stringify({ before: item.before, after: item.after }, null, 2)}
                        </pre>
                      </details>
                    </li>
                  ))}
                </ol>
              )}
              {olderHistory && (
                <button
                  type="button"
                  className="secondary-button"
                  disabled={busy}
                  onClick={() => void loadHistory(profileEdits, olderHistory)}
                >
                  {busy ? "Loading…" : "Show older activity"}
                </button>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
