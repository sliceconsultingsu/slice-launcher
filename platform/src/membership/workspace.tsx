"use client";
import { useCallback, useEffect, useState } from "react";
import { SignInCard } from "./sign-in-card";
import { ConnectedApps } from "../ai-connections/connected-apps";
import type { Audit, Command, OwnAction, View } from "./contracts";
import { AddMember, LevelEditor, MemberEditor, ProfileEditor } from "./editors";
import { organizationRole } from "./access-summary";
import { BuildWithAiCard, Overview, type ActivityLoad } from "./overview";
import { Avatar } from "../people/avatar";
import { profileUrl } from "../people/owners";
import { PhotoPicker } from "../people/photo-picker";
import { HistoryAtSlice, Roster } from "./roster";
import type { AppUse } from "../usage/usage";
import { assignedRole } from "./semester";

type Tab = "overview" | "profile" | "connected" | "roster" | "members" | "levels" | "history";
/**
 * Each tab's place in the page's address, such as /account#connected-apps, so a link can open
 * one and a reload stays on it.
 */
const HASH_FOR_TAB: Record<Tab, string> = {
  overview: "#overview",
  profile: "#profile",
  connected: "#connected-apps",
  roster: "#positions-and-projects",
  members: "#members",
  levels: "#access-levels",
  history: "#activity",
};
const tabForHash = (hash: string) =>
  (Object.keys(HASH_FOR_TAB) as Tab[]).find((tab) => HASH_FOR_TAB[tab] === hash);
async function readResponse(response: Response) {
  const body = (await response.json()) as { error?: string } & Partial<View>;
  if (!response.ok) throw new Error(body.error ?? "Unable to load membership.");
  return body;
}
export function MembershipWorkspace() {
  const [view, setView] = useState<View | null>(null);
  const [enroll, setEnroll] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>("overview");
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
  // A link can name the tab it wants; the page opens on the overview otherwise.
  // The tab the address asked for, until the account has loaded and it has been opened.
  const [asked, setAsked] = useState<Tab | null>(null);
  useEffect(() => {
    const readHash = () => setAsked(tabForHash(window.location.hash) ?? null);
    readHash();
    window.addEventListener("hashchange", readHash);
    return () => window.removeEventListener("hashchange", readHash);
  }, []);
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
  const save = async (command: Command | { type: "join" }) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/membership", {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ revision: view?.revision, command }),
      });
      const result = (await readResponse(response)) as View;
      setView(result);
      setEnroll(false);
      setNotice(command.type === "join" ? "Profile created." : "Changes saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save changes.");
    } finally {
      setBusy(false);
    }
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
  const showTab = async (next: Tab) => {
    setTab(next);
    setAsked(null);
    window.history.replaceState(null, "", HASH_FOR_TAB[next]);
    setSelected("");
    setSearch("");
    setNotice("");
    setError("");
    if (next === "history") await loadHistory(profileEdits);
  };
  const can = (permission: string) => view?.permissions.includes(permission) ?? false;
  const tabs: { id: Tab; label: string; visible: boolean }[] = [
    { id: "overview", label: "Overview", visible: true },
    { id: "profile", label: "My profile", visible: true },
    { id: "connected", label: "AI connections", visible: view?.me.status === "active" },
    {
      id: "roster",
      label: "Positions and projects",
      visible: can("members.read") || can("members.manage") || can("projects.manage"),
    },
    { id: "members", label: "Members", visible: can("members.read") || can("members.manage") },
    { id: "levels", label: "Access levels", visible: can("levels.manage") },
    { id: "history", label: "Activity", visible: can("audit.read") },
  ];
  const activeTab = tabs.find((item) => item.id === tab)?.visible ? tab : "overview";
  const open = view && asked && tabs.find((item) => item.id === asked)?.visible ? asked : null;
  useEffect(() => {
    if (open) void showTab(open);
    // Opening the asked-for tab is done once, when the account first knows it may be shown.
  }, [open]);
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
          <h1>Your account</h1>
        </div>
        {view && (
          <button
            className="secondary-button"
            onClick={() => void load()}
            disabled={busy || loading}
          >
            Refresh
          </button>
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
      {loading && <p role="status">Loading your account…</p>}
      {!loading && !view && !enroll && (
        <SignInCard
          error={
            typeof window === "undefined"
              ? null
              : new URLSearchParams(window.location.search).get("sign_in_error")
          }
        />
      )}
      {!loading && enroll && (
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
          <nav className="account-tabs" aria-label="Account sections">
            {tabs
              .filter((item) => item.visible)
              .map((item) => (
                <button
                  key={item.id}
                  aria-current={activeTab === item.id ? "page" : undefined}
                  disabled={busy}
                  onClick={() => void showTab(item.id)}
                >
                  {item.label}
                </button>
              ))}
          </nav>
          {view.me.status === "pending" && (
            <p className="notice">
              Your profile is ready. An administrator needs to approve your membership and assign an
              access level.
            </p>
          )}
          {view.me.status === "suspended" && (
            <p className="notice">Your access has been suspended. Contact a Slice admin.</p>
          )}
          {activeTab === "overview" && (
            <Overview
              view={view}
              activity={activity}
              onEdit={() => void showTab("profile")}
              onRoster={
                tabs.find((item) => item.id === "roster")?.visible
                  ? () => void showTab("roster")
                  : undefined
              }
            />
          )}
          {activeTab === "profile" && (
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
                  <form method="post" action="/api/auth/logout">
                    <button type="submit" className="text-button">
                      Sign out
                    </button>
                    <button type="submit" name="everywhere" value="1" className="text-button">
                      Sign out everywhere
                    </button>
                  </form>
                </aside>
                <HistoryAtSlice view={view} />
              </div>
              <ProfileEditor key={view.revision} view={view} save={save} busy={busy} />
            </div>
          )}
          {activeTab === "connected" && (
            <div className="connected-grid">
              <ConnectedApps />
              <BuildWithAiCard />
            </div>
          )}
          {activeTab === "roster" && <Roster view={view} save={save} busy={busy} />}
          {activeTab === "members" && (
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
          {activeTab === "levels" && (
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
          {activeTab === "history" && (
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
