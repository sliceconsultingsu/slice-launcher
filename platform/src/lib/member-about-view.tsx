"use client";
// The launcher's page for an app a member made (docs/member-apps.md): the same page every app
// has, plus, for its owners, where it stands and the ways to take it offline or delete it.
import { useCallback, useEffect, useState } from "react";
import Markdown from "react-markdown";
import type { AppView, Command, View } from "../membership/contracts";
import {
  loadView,
  MembershipRequestError,
  saveCommand,
  type NeedsProfile,
} from "../membership/membership-client";
import { SignInCard } from "../membership/sign-in-card";
import { AboutContent } from "./about-view";
import {
  memberAppUrl,
  memberLauncherApp,
  openAddress,
  publicRule,
  skillUrl,
  workspaceUrl,
} from "./member-app-model";

export type MemberAppInfo = {
  guide: string;
  versions?: { version: number; at: string; by: string; byHand?: boolean }[];
  /** The tools the live version offers to a member's AI (src/member-apps/info.ts). */
  tools?: {
    list: {
      name: string;
      description: string;
      readOnly: boolean;
      power: string | null;
      input?: unknown;
    }[];
    approved: boolean;
    digest?: string;
  };
  /** How much of people's details in Slice's history the app is told (docs/history.md). */
  history?: { details: "offered" | "all" | null };
  /** Whether a Slice admin has let this app's server code ask the outside model. */
  model?: { allowed: boolean };
  /**
   * Whether people outside Slice can open this app's pages under /open/: a Slice admin's say for
   * this app, and whether open pages are switched on for all of Slice OS. For everyone.
   */
  open?: { allowed: boolean; on: boolean };
  /**
   * The kinds of file a person can hand this app from Files, by ending, and which of them a
   * Slice admin agreed to. For everyone; left out for an app that opens nothing.
   */
  files?: { opens: string[]; allowed: string[] };
  /** Who the app is shared with, for its owners and editors. */
  sharing?: {
    visibility: "private" | "public";
    people: { id: string; name: string; role: "owner" | "editor" | "viewer" }[];
  };
  /** How the app has been used lately, for its owners and editors (src/usage/usage.ts). */
  use?: {
    days: number;
    from: string;
    people: { id: string; name: string; opens: number; seconds: number; lastDay: string }[];
    byDay: { day: string; people: number; opens: number; seconds: number }[];
    /** Totals inside the app, and how many people: never who. Missing from an older answer. */
    screens?: { name: string; label: string; times: number; people: number }[];
    events?: { name: string; label: string; times: number; people: number }[];
  };
  /** Whether the app keeps data on Slice OS, in a database of its own. */
  server?: boolean;
};
export type MemberAboutLoad =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "failed"; message: string }
  /** `info` is null when the membership view does not mention the app. */
  | { kind: "loaded"; view: View | NeedsProfile; info: MemberAppInfo | null };

/**
 * The tools an app offers to a member's AI. The app's owners and editors see each tool as an AI
 * is told of it. They are offered to the people the app is shared with as soon as they are live:
 * nobody agrees to them first.
 */
function MemberAppTools({ told, info }: { told: AppView; info: MemberAppInfo }) {
  const tools = info.tools;
  if (!tools || tools.list.length === 0) return null;
  // An editor is told what the tools are, as an owner is.
  const manages = told.canEdit && tools.digest !== undefined;
  const Heading = manages ? "h3" : "h2";
  return (
    <div className={manages ? "member-panel member-tools" : "member-tools"}>
      <Heading>Tools for your AI</Heading>
      {!manages ? (
        <p>
          If your AI is <a href="/connect-ai">connected to Slice</a>, it can use these in this app
          for you.
        </p>
      ) : (
        <p>
          The AI of everyone this app is shared with is offered these tools, as soon as the version
          that has them is live. Each description below was written by the app&apos;s maker and is
          read by other members&apos; AI.
        </p>
      )}
      <ul className="manage-list">
        {tools.list.map((tool) => (
          <li key={tool.name}>
            <div>
              <p>
                <code>{tool.name}</code> · {tool.readOnly ? "Reads only" : "Can change things"} ·{" "}
                {tool.power === null ? "Anyone who can open the app" : `Needs “${tool.power}”`}
              </p>
              <p>{tool.description}</p>
              {tool.input !== undefined && (
                <details>
                  <summary>What it takes</summary>
                  <pre>{JSON.stringify(tool.input, null, 2)}</pre>
                </details>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

const TOLD = {
  none: "This app is told Slice's history by name only: who was a member, who held which office, and who was on which team.",
  offered:
    "This app is also told what people offered so members could reach them, and their studies and work: alumni email, LinkedIn, college, majors, employer and the like. Anyone using the app can be shown these.",
  all: "This app is told everything Slice's history says about people, including phone numbers, birthdays, personal email addresses and standing. Those go to the app's server code only, never to its pages, and the app decides who is shown them.",
};
/**
 * How much of what Slice's history says about people this app is told (docs/history.md). The
 * people who run the app are told where it stands; only a Slice admin can change it.
 */
function MemberAppHistory({
  told,
  info,
  admin,
  save,
  busy,
}: {
  told: AppView;
  info: MemberAppInfo;
  admin: boolean;
  save: (command: Command) => void;
  busy: boolean;
}) {
  const level = info.history?.details ?? "none";
  const [pick, setPick] = useState<"none" | "offered" | "all">(level);
  if (!info.history || !told.canEdit) return null;
  return (
    <div className="member-panel">
      <h3>People's details</h3>
      <p>{TOLD[level]}</p>
      {!admin ? (
        <p>Only a Slice admin can change this.</p>
      ) : (
        <div className="manage-add">
          <label>
            What this app is told about people
            <select value={pick} onChange={(event) => setPick(event.target.value as typeof pick)}>
              <option value="none">Names only</option>
              <option value="offered">What people offered, and their studies and work</option>
              <option value="all">Everything, private details to its server code only</option>
            </select>
          </label>
          <button
            className="secondary-button"
            type="button"
            disabled={busy || pick === level}
            onClick={() =>
              save({
                type: "memberapp.history",
                id: told.id,
                details: pick === "none" ? null : pick,
              })
            }
          >
            Save
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Whether this app's server code may ask the outside model (docs/models.md). The people who run
 * the app are told where it stands; only a Slice admin can change it.
 */
function MemberAppModel({
  told,
  info,
  admin,
  save,
  busy,
}: {
  told: AppView;
  info: MemberAppInfo;
  admin: boolean;
  save: (command: Command) => void;
  busy: boolean;
}) {
  if (!info.model || !told.canEdit) return null;
  const allowed = info.model.allowed;
  return (
    <div className="member-panel">
      <h3>Outside model</h3>
      <p>
        {allowed
          ? "This app's server code may ask the model Slice OS is connected to. Whatever the code sends leaves Slice and goes to that model's provider."
          : "This app cannot ask an outside model. Nothing it holds leaves Slice."}
      </p>
      {!admin ? (
        <p>Only a Slice admin can change this.</p>
      ) : (
        <button
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={() => save({ type: "memberapp.model", id: told.id, allow: !allowed })}
        >
          {allowed ? "Stop this app asking the model" : "Let this app ask the model"}
        </button>
      )}
    </div>
  );
}

/**
 * Whether people outside Slice can open this app's pages under /open/ without signing in
 * (docs/member-apps.md, "Pages open to people outside Slice"). Everyone who sees the app's page
 * is told, since someone using an app should know it has a public side; only a Slice admin can
 * change it.
 */
export function MemberAppOpen({
  told,
  info,
  admin,
  save,
  busy,
}: {
  told: AppView;
  info: MemberAppInfo;
  admin: boolean;
  save: (command: Command) => void;
  busy: boolean;
}) {
  if (!info.open) return null;
  const { allowed, on } = info.open;
  return (
    <div className="member-panel">
      <h3>Open pages</h3>
      <p>
        {allowed
          ? "People outside Slice can open this app's pages under /open/ without signing in. Whatever they send there is kept by this app."
          : "Only members can open this app. Nobody outside Slice can."}
      </p>
      {allowed && !on && <p>Open pages are switched off for all of Slice OS just now.</p>}
      {admin ? (
        <button
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={() => save({ type: "memberapp.open", id: told.id, allow: !allowed })}
        >
          {allowed
            ? "Close this app to people outside Slice"
            : "Open this app's /open/ pages to anyone"}
        </button>
      ) : (
        told.canEdit && <p>Only a Slice admin can change this.</p>
      )}
    </div>
  );
}

/** "csv", "csv and xlsx", "csv, tsv and xlsx". */
const listed = (words: readonly string[]) =>
  words.length < 2
    ? words.join("")
    : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

/**
 * Which kinds of file a person can hand this app from Files, and whether a Slice admin has
 * agreed to it being offered to the people it is shared with (docs/files.md, "Opening a file
 * with an app"). Everyone who sees the app's page is told; only a Slice admin can change it.
 */
export function MemberAppFiles({
  told,
  info,
  admin,
  save,
  busy,
}: {
  told: AppView;
  info: MemberAppInfo;
  admin: boolean;
  save: (command: Command) => void;
  busy: boolean;
}) {
  if (!info.files?.opens.length) return null;
  const { opens, allowed } = info.files;
  const waiting = opens.filter((ending) => !allowed.includes(ending));
  return (
    <div className="member-panel">
      <h3>Files</h3>
      <p>
        {waiting.length === 0
          ? `Members who can open this app are offered it in Files for ${listed(opens)} files. It is given only a file a person chooses, and acts as that person.`
          : `This app says it opens ${listed(opens)} files. Until a Slice admin agrees, only the people who run it are offered it in Files${
              waiting.length < opens.length ? ` for ${listed(waiting)} files` : ""
            }.`}
      </p>
      {admin ? (
        <button
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={() =>
            save({
              type: "memberapp.files",
              id: told.id,
              // The list this page was shown: one that changed since is refused, not agreed to.
              opens: waiting.length === 0 ? null : opens,
            })
          }
        >
          {waiting.length === 0
            ? "Stop offering this app in Files"
            : "Let members open files with this app"}
        </button>
      ) : (
        told.canEdit && <p>Only a Slice admin can change this.</p>
      )}
    </div>
  );
}

/** Where the app stands, and the ways to take it offline or delete it. For its owners. */
export function MemberAppPanel({
  told,
  address,
  save,
  busy,
}: {
  told: AppView;
  address: string | null;
  save: (command: Command) => void;
  busy: boolean;
}) {
  const [deleting, setDeleting] = useState(false);
  const manage = told.member?.manage;
  if (!manage) return null;
  // A skill (docs/skills.md) is kept live, taken offline and deleted as an app is.
  const skill = told.member?.kind === "skill";
  const thing = skill ? "skill" : "app";
  return (
    <div className="member-panel">
      <h3>Live or offline</h3>
      {manage.latest === 0 ? (
        <p>
          Nothing has been published yet. Ask your AI to publish it; it uses the{" "}
          <code>{skill ? "slice_skill_publish" : "slice_app_publish"}</code> tool.
        </p>
      ) : (
        <>
          <p>
            {manage.liveVersion === null
              ? manage.preview === null
                ? "Offline. Nobody can open it."
                : "Nothing is live yet."
              : `Version ${manage.liveVersion} is live`}
            {manage.liveVersion !== null && address && (
              <>
                {" at "}
                <a href={address}>{address}</a>
              </>
            )}
            {manage.liveVersion !== null && "."}
          </p>
          {manage.preview !== null && (
            <p>
              Version {manage.preview} is being shown to this {thing}&apos;s owners and editors in
              place of it.
              {!skill && " Its server code, if it has any, works on the app's real data."}
            </p>
          )}
          <p className="field-note">
            Every version is kept. To look at one or bring it back, choose <strong>History</strong>{" "}
            {skill ? (
              <>
                on <a href={skillUrl(told.id)}>the skill&apos;s page</a>.
              </>
            ) : (
              <>
                in <a href={workspaceUrl(told.id)}>the app&apos;s view</a>.
              </>
            )}
          </p>
          {manage.liveVersion !== null && (
            <button
              className="secondary-button"
              type="button"
              disabled={busy}
              onClick={() => save({ type: "memberapp.live", id: told.id, version: null })}
            >
              Take offline
            </button>
          )}
        </>
      )}
      <h3>Delete</h3>
      {deleting ? (
        <div className="notice manage-confirm" role="alert">
          <p>
            Delete {told.member?.name}? It goes offline for everyone, and its ID can never be used
            again.
          </p>
          <div className="manage-actions">
            <button
              className="primary-button"
              type="button"
              disabled={busy}
              onClick={() => save({ type: "memberapp.delete", id: told.id })}
            >
              Delete
            </button>
            <button className="secondary-button" type="button" onClick={() => setDeleting(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button className="secondary-button" type="button" onClick={() => setDeleting(true)}>
          Delete this {thing}
        </button>
      )}
    </div>
  );
}

export function MemberAboutContent({
  appId,
  load,
  save,
  reload,
  busy = false,
  notice = "",
  error = "",
}: {
  appId: string;
  load: MemberAboutLoad;
  save: (command: Command) => void;
  reload: () => void;
  busy?: boolean;
  notice?: string;
  error?: string;
}) {
  const back = (
    <nav className="guide-actions" aria-label="App page actions">
      <a className="guide-back" href="/">
        <span aria-hidden="true">←</span> Applications
      </a>
    </nav>
  );
  if (load.kind === "loading") return <div aria-busy="true" />;
  if (load.kind === "signed-out")
    return (
      <>
        {back}
        <SignInCard error={null} />
      </>
    );
  if (load.kind === "failed")
    return (
      <>
        {back}
        <section className="account-card">
          <h1>App</h1>
          <p className="notice error-notice" role="alert">
            {load.message}
          </p>
          <button className="secondary-button" type="button" onClick={reload}>
            Try again
          </button>
        </section>
      </>
    );
  const { view, info } = load;
  if ("needsEnrollment" in view || view.me.status !== "active")
    return (
      <>
        {back}
        <section className="account-card">
          <h1>App</h1>
          <p>Your Slice membership is not active yet, so you cannot open apps.</p>
          <a className="primary-button" href="/account">
            Go to your account
          </a>
        </section>
      </>
    );
  const told = view.apps.find((item) => item.id === appId);
  const app = told ? memberLauncherApp(told) : null;
  // An app this person is not on is described exactly like one that does not exist.
  if (!told || !app || !info)
    return (
      <>
        {back}
        <section className="account-card">
          <h1>App</h1>
          <p>There is no app here that you can open.</p>
          <p>If someone sent you this link, ask them to add you to the app.</p>
        </section>
      </>
    );
  const offline = !told.member?.live;
  // The app's owners and editors can open its preview even while nothing is live.
  const openable = !offline || (told.member?.manage?.preview ?? null) !== null;
  // A skill opens at its page on Slice OS; it has no address of its own to show.
  const skill = told.member?.kind === "skill";
  const address = skill ? null : memberAppUrl(appId, view.appHost);
  return (
    <AboutContent
      app={app}
      load={{ kind: "loaded", view }}
      save={save}
      reload={reload}
      busy={busy}
      notice={notice}
      error={error}
      openHref={openable ? openAddress(told, view.appHost) : null}
      publicRule={publicRule(told, view.me.owner)}
      publicRequestedBy={told.member?.manage?.publicRequestedBy ?? null}
      guide={
        <>
          <h1>{app.name}</h1>
          {offline && !told.canEdit ? (
            <p>This app is offline. Ask its owners when it will be back.</p>
          ) : (
            <>
              {/* Raw HTML is never rendered; react-markdown also strips unsafe link protocols. */}
              <Markdown skipHtml>{info.guide}</Markdown>
              {/* The app's owners see its tools with the rest of what they manage. */}
              {!told.canManage && <MemberAppTools told={told} info={info} />}
              {/* Likewise whether the app has a public side: its owners see it under Manage. */}
              {!told.canManage && (
                <MemberAppOpen
                  told={told}
                  info={info}
                  admin={view.me.owner}
                  save={save}
                  busy={busy}
                />
              )}
              {!told.canManage && (
                <MemberAppFiles
                  told={told}
                  info={info}
                  admin={view.me.owner}
                  save={save}
                  busy={busy}
                />
              )}
            </>
          )}
        </>
      }
    >
      <MemberAppTools told={told} info={info} />
      <MemberAppHistory told={told} info={info} admin={view.me.owner} save={save} busy={busy} />
      <MemberAppModel told={told} info={info} admin={view.me.owner} save={save} busy={busy} />
      <MemberAppOpen told={told} info={info} admin={view.me.owner} save={save} busy={busy} />
      <MemberAppFiles told={told} info={info} admin={view.me.owner} save={save} busy={busy} />
      <MemberAppPanel told={told} address={address} save={save} busy={busy} />
    </AboutContent>
  );
}

/** Loads the signed-in person's membership view and the app's guide, and shows the page. */
export function MemberAboutView({ appId }: { appId: string }) {
  const [load, setLoad] = useState<MemberAboutLoad>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const read = useCallback(
    async (view: View | NeedsProfile): Promise<MemberAboutLoad> => {
      if ("needsEnrollment" in view || !view.apps.some((item) => item.id === appId))
        return { kind: "loaded", view, info: null };
      const response = await fetch(`/api/member-apps/${appId}`, {
        cache: "no-store",
        redirect: "error",
      });
      return {
        kind: "loaded",
        view,
        info: response.ok ? ((await response.json()) as MemberAppInfo) : null,
      };
    },
    [appId],
  );
  const reload = useCallback(async () => {
    setNotice("");
    setError("");
    try {
      setLoad(await read(await loadView()));
    } catch (e) {
      setLoad(
        e instanceof MembershipRequestError && e.signedOut
          ? { kind: "signed-out" }
          : { kind: "failed", message: "This page could not be loaded." },
      );
    }
  }, [read]);
  useEffect(() => {
    void reload();
  }, [reload]);
  const save = async (command: Command) => {
    if (load.kind !== "loaded" || !("me" in load.view)) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      setLoad(await read(await saveCommand(load.view.revision, command)));
      setNotice("Changes saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save changes.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <MemberAboutContent
      appId={appId}
      load={load}
      save={(command) => void save(command)}
      reload={() => void reload()}
      busy={busy}
      notice={notice}
      error={error}
    />
  );
}
