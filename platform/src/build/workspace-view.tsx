"use client";
// The page one app opens on (docs/member-apps.md): the app itself, filling the window under one
// slim bar, for everyone who can open it. Someone who does not run the app gets the bar with its
// name and Details, and nothing else. For its owners and editors it is the app's workspace: its code is in a panel on the right that starts closed; a
// person can read every file there, change the text ones and save the result as a preview only
// its owners and editors see. An app nobody has built yet is an empty grid with the message
// for its maker's own AI. This page notices when that AI publishes and shows the new version.
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { loadConnections } from "../ai-connections/connected-apps";
import { CopyField } from "../connect-ai/copy-field";
import { AppCardMenu, type AppCardMenuItem } from "../lib/app-card-menu";
import type { AppPopupKind } from "../lib/app-grid-view";
import { useAppPopup } from "../lib/app-popup-state";
import { loadView, MembershipRequestError, saveCommand } from "../membership/membership-client";
import { SignInCard } from "../membership/sign-in-card";
import {
  briefFor,
  openedApp,
  STAGE_BADGE,
  STAGE_LABEL,
  workspaceApp,
  type BuildApp,
  type BuildLoad,
  type OpenedApp,
} from "./model";
import { PrivateHint } from "@slice/ui";
import { loadFiles, readPicked, saveEdit, WorkspaceRequestError } from "./workspace-client";
import {
  changedPaths,
  clampCodeWidth,
  CODE_MAX,
  CODE_MIN,
  CODE_STEP,
  CODE_WIDTH,
  describeFile,
  isTextPath,
  MAX_ADDED_BYTES,
  NOTHING_PENDING,
  orderFiles,
  pathFor,
  pathProblem,
  saveBody,
  shownFiles,
  sizeOf,
  starterPage,
  unsavedCount,
  type Pending,
  type Texts,
  type WorkspaceFiles,
} from "./workspace-model";
import { BrandMark } from "../lib/brand-mark";

/** How often the page asks whether the app has a new version, while it is in view. */
const CHECK_MS = 15_000;

/**
 * What the app's own frame may do. It keeps its own address, so it signs in and calls its own
 * server as usual, and a link it opens in a new tab opens as it would at that address. It cannot
 * move the launcher's page somewhere else.
 */
const FRAME_RULES =
  "allow-scripts allow-same-origin allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox";
/**
 * What the frame is trusted with beyond a page of another address: putting text on the
 * clipboard, which an app's Copy button needs. Nothing else is handed to it.
 */
const FRAME_ALLOW = "clipboard-write";

/** A file's ID, as Files makes them (src/files/service.ts). */
const FILE_ID = /^[A-Za-z0-9_-]{22}$/;
/**
 * The address an app is shown at in its frame. A person who chose "Open with" on a file arrives
 * at this page with ?file=<id> (docs/files.md, "Open with"), and the app is told the same. Only
 * that one thing is passed on, and only when it is a file's ID: nothing else in this page's
 * address reaches the app.
 */
export function frameAddress(address: string, search: string): string {
  const file = new URLSearchParams(search).get("file");
  return file !== null && FILE_ID.test(file)
    ? `${address.replace(/\/$/, "")}/?file=${file}`
    : address;
}
/** This page's own query, or none where there is no page (a test that draws to text). */
const pageSearch = () => (typeof window === "undefined" ? "" : window.location.search);

type Actions = {
  onOpen: (path: string) => void;
  onType: (text: string) => void;
  onSave: () => void;
  onUndo: () => void;
  /** Starts a new, empty text file at this path and opens it; nothing is saved yet. */
  onNewFile: (path: string) => void;
  /** Takes files chosen on the person's computer, to be added when they save. */
  onPick: (files: File[]) => void;
  /** Takes a file out of the app when they save, or drops one added and not saved. */
  onRemove: (path: string) => void;
  /** Puts back a file marked for removal. */
  onKeep: (path: string) => void;
  /** Opens the code with a first screen to start from, for an app with nothing published. */
  onStart: () => void;
  onLive: () => void;
  /** Loads the version the app is at now, dropping anything unsaved. */
  onRefresh: () => void;
  onReloadFrame: () => void;
  /** Opens or closes the code panel. */
  onCode: () => void;
  /** Sets the code panel's width, in pixels. */
  onResize: (width: number) => void;
  /** Opens the app's Details or Settings over the page. */
  onPopup: (kind: AppPopupKind) => void;
  /** Opens or closes the message that asks the person's AI for a change. */
  reload: () => void;
};

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="build-message">
      <section className="account-card">
        <h1>{title}</h1>
        {children}
      </section>
    </div>
  );
}

/** Chooses files, or a whole folder, from the person's computer. */
function PickFiles({
  label,
  folder = false,
  className = "secondary-button",
  onPick,
}: {
  label: string;
  folder?: boolean;
  className?: string;
  onPick: (files: File[]) => void;
}) {
  return (
    <label className={className}>
      {label}
      <input
        className="sr-only"
        type="file"
        multiple
        // A folder is chosen whole, with the places of its files inside it.
        {...(folder ? { webkitdirectory: "" } : {})}
        onChange={(event) => {
          const picked = [...(event.target.files ?? [])];
          // So choosing the same file again is still a change.
          event.target.value = "";
          if (picked.length) onPick(picked);
        }}
      />
    </label>
  );
}

/**
 * The files of the version being shown, with what the person has added and removed, and the one
 * that is open, in the panel on the right. Before anything is published it starts empty, so an
 * app can be built here by hand.
 */
function Code({
  app,
  files,
  open,
  texts,
  pending,
  busy,
  actions,
}: {
  app: BuildApp;
  files: WorkspaceFiles | null;
  open: string | null;
  texts: Texts;
  pending: Pending;
  busy: boolean;
  actions: Actions;
}) {
  const [naming, setNaming] = useState<string | null>(null);
  const head = (note: string) => (
    <div className="build-pane-head">
      <h2 id="build-code-title">Code</h2>
      <p className="field-note">{note}</p>
      <button className="secondary-button" type="button" onClick={actions.onCode}>
        Close<span className="sr-only"> the code</span>
      </button>
    </div>
  );
  const starting = app.shown === null;
  if (!starting && (!files || files.version === null))
    return (
      <>
        {head(`Version ${app.shown}`)}
        <p role="status">Loading the code…</p>
      </>
    );
  const listed = orderFiles(shownFiles(starting ? [] : (files?.files ?? []), pending)).map(
    (item) => ({ ...item, added: item.path in pending.added }),
  );
  const changed = changedPaths(texts);
  const unsaved = unsavedCount(texts, pending);
  const file = listed.find((item) => item.path === open) ?? null;
  const added = file?.added ? pending.added[file.path] : undefined;
  const text = added ? added.text : file ? texts[file.path]?.now : undefined;
  const taken = listed.map((item) => item.path);
  const problem = naming === null ? null : pathProblem(naming.trim(), taken);
  const exists = naming !== null && taken.includes(naming.trim());
  const submit = (event: FormEvent) => {
    event.preventDefault();
    actions.onSave();
  };
  return (
    <>
      {head(
        starting
          ? "Nothing published yet"
          : `Version ${files!.version}${
              files!.by
                ? `, ${files!.byHand ? "changed by hand by" : "published by"} ${files!.by}`
                : ""
            }`,
      )}
      {listed.length > 0 && (
        <div className="build-file-choice">
          <label htmlFor="build-file">File</label>
          <select
            id="build-file"
            value={file?.path ?? ""}
            onChange={(event) => actions.onOpen(event.target.value)}
          >
            {file === null && <option value="">Choose a file</option>}
            {listed.map((item) => (
              <option key={item.path} value={item.path}>
                {item.path}: {describeFile(item.path).toLowerCase()}
                {item.added
                  ? " (new, not saved)"
                  : changed.includes(item.path)
                    ? " (changed, not saved)"
                    : ""}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="build-file-tools">
        <button
          className="secondary-button"
          type="button"
          aria-expanded={naming !== null}
          onClick={() => setNaming((was) => (was === null ? "" : null))}
        >
          New file
        </button>
        <PickFiles label="Add files" onPick={actions.onPick} />
        <PickFiles label="Add a folder" folder onPick={actions.onPick} />
        {file && file.path !== "index.html" && file.path !== "worker.js" && (
          <button
            className="secondary-button"
            type="button"
            onClick={() => actions.onRemove(file.path)}
          >
            Remove {file.path}
          </button>
        )}
      </div>
      {naming !== null && (
        <form
          className="build-new-file"
          onSubmit={(event) => {
            event.preventDefault();
            if (problem || exists) return;
            actions.onNewFile(naming.trim());
            setNaming(null);
          }}
        >
          <label htmlFor="build-new-path">Name of the new file</label>
          <input
            id="build-new-path"
            value={naming}
            placeholder="about.html, css/site.css, js/app.js"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            aria-describedby="build-new-note"
            onChange={(event) => setNaming(event.target.value)}
          />
          <p className="field-note" id="build-new-note">
            {naming.trim() === ""
              ? "Its ending says what it is: .html a screen, .css how it looks, .js what it does."
              : exists
                ? "There is already a file with that name."
                : (problem ?? `${describeFile(naming.trim())}. It is added when you save.`)}
          </p>
          <div className="build-app-actions">
            <button
              className="secondary-button"
              type="submit"
              disabled={naming.trim() === "" || problem !== null || exists}
            >
              Create it
            </button>
            <button className="text-button" type="button" onClick={() => setNaming(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {pending.removed.length > 0 && (
        <ul className="build-removed" aria-label="Files to be removed when you save">
          {pending.removed.map((path) => (
            <li key={path}>
              <span>{path} will be removed when you save.</span>
              <button className="text-button" type="button" onClick={() => actions.onKeep(path)}>
                Keep it
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="build-editor-form" onSubmit={submit}>
        {listed.length === 0 ? (
          <p>
            There is no code yet. Start a new file called index.html, which is the first screen, or
            add files from your computer. Your AI can also publish a first preview here.
          </p>
        ) : file === null ? (
          <p>Choose a file to read it.</p>
        ) : !file.text ? (
          <p>
            <strong>{file.path}</strong> is not text
            {file.size === null ? "" : ` (${sizeOf(file.size)})`}, so it cannot be read or changed
            here.{" "}
            {file.added
              ? "It is added when you save."
              : "Add a file with the same name to replace it."}
          </p>
        ) : text === undefined ? (
          <p role="status">Loading {file.path}…</p>
        ) : (
          <>
            <label className="sr-only" htmlFor="build-editor">
              The text of {file.path}
            </label>
            <textarea
              id="build-editor"
              className="build-editor"
              value={text}
              onChange={(event) => actions.onType(event.target.value)}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              wrap="off"
            />
          </>
        )}
        <div className="build-app-actions">
          <button className="primary-button" type="submit" disabled={busy || unsaved === 0}>
            Save as preview
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={busy || unsaved === 0}
            onClick={actions.onUndo}
          >
            Undo my changes
          </button>
        </div>
        <p className="field-note">
          {unsaved === 0
            ? "Change the text, start a new file or add files, then save. "
            : `${unsaved === 1 ? "1 file" : `${unsaved} files`} changed and not saved. `}
          A save is a preview only the owners and editors of {app.name} see. Everyone else keeps
          what is live until {app.canGoLive ? "you choose Make it live" : "an owner makes it live"}.
        </p>
      </form>
    </>
  );
}

/**
 * The edge between the app and its code, which a person drags or moves with the arrow keys to
 * make the code wider or narrower. Left makes the code wider, because the code is on the right.
 */
function Splitter({ width, onResize }: { width: number; onResize: (width: number) => void }) {
  const drag = useRef<{ from: number; width: number } | null>(null);
  return (
    <div
      className="build-splitter"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Width of the code"
      aria-controls="build-code"
      aria-valuenow={width}
      aria-valuemin={CODE_MIN}
      aria-valuemax={CODE_MAX}
      // Holding the pointer keeps the drag going while it passes over the app's own frame.
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { from: event.clientX, width };
      }}
      onPointerMove={(event) => {
        if (drag.current) onResize(drag.current.width + drag.current.from - event.clientX);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={(event) => {
        const to =
          event.key === "ArrowLeft"
            ? width + CODE_STEP
            : event.key === "ArrowRight"
              ? width - CODE_STEP
              : event.key === "Home"
                ? CODE_MIN
                : event.key === "End"
                  ? CODE_MAX
                  : null;
        if (to === null) return;
        event.preventDefault();
        onResize(to);
      }}
    />
  );
}

/**
 * An app nobody has built yet: an empty grid, the message for its maker's own AI, and the ways
 * to start it by hand instead.
 */
function Blank({
  app,
  saves,
  connected,
  actions,
}: {
  app: BuildApp;
  saves: boolean;
  connected: boolean | null;
  actions: Actions;
}) {
  const message = briefFor(app, { saves });
  return (
    <div className="build-blank">
      <svg className="build-grid" aria-hidden="true">
        <defs>
          <pattern id="build-grid-cell" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M24 0H0V24" fill="none" stroke="currentColor" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#build-grid-cell)" />
      </svg>
      <section className="account-card build-blank-card" aria-labelledby="build-blank-title">
        <h2 id="build-blank-title">Nothing here yet</h2>
        <h3>Build it with your AI</h3>
        <p>Paste this into your AI. What it builds appears here on its own.</p>
        {connected === false && (
          <p className="notice">
            Your AI is not connected to Slice yet, so it cannot build here.{" "}
            <a href="/connect-ai">Connect your AI</a> first, then come back.
          </p>
        )}
        <CopyField
          id={`brief-${app.id}`}
          label="Message for your AI"
          value={message}
          buttonLabel="Copy the message"
          multiline
          rows={message.includes("\n") ? 7 : 2}
        />
        <h3>Or build it by hand</h3>
        <p>
          Write the code yourself, or bring files from your computer. You can do both, and still
          hand it to your AI later.
        </p>
        <div className="build-blank-actions">
          <button className="secondary-button" type="button" onClick={actions.onStart}>
            Start with a first screen
          </button>
          <PickFiles label="Add files" onPick={actions.onPick} />
          <PickFiles label="Add a folder" folder onPick={actions.onPick} />
        </div>
      </section>
    </div>
  );
}

/** The app itself, at its own address, as its owners and editors see it. */
function Running({
  app,
  saves,
  connected,
  frame,
  actions,
}: {
  app: BuildApp;
  saves: boolean;
  connected: boolean | null;
  frame: number;
  actions: Actions;
}) {
  if (app.shown === null)
    return <Blank app={app} saves={saves} connected={connected} actions={actions} />;
  if (app.address === null || app.stage === "offline")
    return (
      <div className="build-message">
        <p className="notice">
          {app.name} is offline, so there is nothing to show. Its code is still here: choose Code
          and save a change to make a preview, or look at a version from History.
          {app.canGoLive ? "" : " An owner puts it live."}
        </p>
      </div>
    );
  return (
    // A new key loads the frame again: after a save, and when Reload is chosen.
    <iframe
      key={frame}
      className="build-frame"
      title={`${app.name}, running`}
      src={frameAddress(app.address, pageSearch())}
      sandbox={FRAME_RULES}
      allow={FRAME_ALLOW}
    />
  );
}

/**
 * The page for someone who can open the app and does not run it: the same bar, with the way
 * back, the app's name, whether it is private, and Details. The app fills the rest.
 */
function Opened({
  app,
  frame,
  popup,
  actions,
}: {
  app: OpenedApp;
  frame: number;
  popup: ReactNode;
  actions: Pick<Actions, "onReloadFrame" | "onPopup">;
}) {
  const running = app.live && app.address !== null;
  const more: AppCardMenuItem[] = [
    ...(running
      ? [
          { label: "Reload the app", onSelect: actions.onReloadFrame },
          {
            label: "Open in a new tab",
            onSelect: () => window.open(app.address!, "_blank", "noopener,noreferrer"),
          },
        ]
      : []),
    { label: "Details", onSelect: () => actions.onPopup("details") },
  ];
  return (
    <div className="build-stage">
      <header className="build-bar">
        <BrandMark compact />
        <a className="build-back" href="/">
          Applications
        </a>
        <div className="build-bar-title">
          <h1>{app.name}</h1>
          {app.isPrivate ? (
            <PrivateHint className="status-badge" />
          ) : (
            <span className="status-badge">Public</span>
          )}
        </div>
        <div className="build-app-actions">
          <AppCardMenu name={app.name} items={more} />
        </div>
      </header>
      <div className="build-workspace" data-code="closed">
        <div className="build-app-pane">
          {running ? (
            <iframe
              key={frame}
              className="build-frame"
              title={`${app.name}, running`}
              src={frameAddress(app.address!, pageSearch())}
              sandbox={FRAME_RULES}
              allow={FRAME_ALLOW}
            />
          ) : (
            <div className="build-message">
              <p className="notice">
                {app.name} is offline, so there is nothing to show. One of its owners can put it
                back; who they are is in Details.
              </p>
            </div>
          )}
        </div>
      </div>
      {popup}
    </div>
  );
}

export function WorkspaceContent({
  appId,
  load,
  files = null,
  open = null,
  texts = {},
  pending = NOTHING_PENDING,
  frame = 0,
  busy = false,
  notice = "",
  error = "",
  newer = null,
  codeOpen = false,
  codeWidth = CODE_WIDTH,
  connected = null,
  popup = null,
  actions,
}: {
  appId: string;
  load: BuildLoad;
  files?: WorkspaceFiles | null;
  open?: string | null;
  texts?: Texts;
  /** Files added and removed by hand and not saved yet. */
  pending?: Pending;
  /** Counts up each time the running app should be loaded again. */
  frame?: number;
  busy?: boolean;
  notice?: string;
  error?: string;
  /** A version newer than the one shown, which the page has not loaded yet. */
  newer?: number | null;
  /** Whether the code panel is open. It starts closed, so the app has the whole window. */
  codeOpen?: boolean;
  codeWidth?: number;
  /** Whether this person has an AI app connected; null while unknown or when it cannot be told. */
  connected?: boolean | null;
  /** Whether the message that asks the person's AI for a change is open. */
  /** The app's Details or Settings, when one is open. */
  popup?: ReactNode;
  actions: Actions;
}) {
  if (load.kind === "loading")
    return (
      <div className="build-message">
        <p role="status">Loading this app…</p>
      </div>
    );
  if (load.kind === "signed-out")
    return (
      <div className="build-message">
        <SignInCard error={null} />
      </div>
    );
  if (load.kind === "failed")
    return (
      <Message title="This app could not be loaded">
        <p className="notice error-notice" role="alert">
          {load.message}
        </p>
        <button className="secondary-button" type="button" onClick={actions.reload}>
          Try again
        </button>
      </Message>
    );
  const { view } = load;
  const app = "needsEnrollment" in view ? null : workspaceApp(view, appId);
  const opened = app || "needsEnrollment" in view ? null : openedApp(view, appId);
  if (opened) return <Opened app={opened} frame={frame} popup={popup} actions={actions} />;
  if (!app || "needsEnrollment" in view)
    return (
      <Message title="App not found">
        <p>There is no app here that you can open. Your apps are on the Slice OS home page.</p>
        <a className="primary-button" href="/">
          Go to your apps
        </a>
      </Message>
    );
  const running = app.shown !== null && app.address !== null && app.stage !== "offline";
  const more: AppCardMenuItem[] = [
    ...(running
      ? [
          { label: "Reload the app", onSelect: actions.onReloadFrame },
          {
            label: "Open in a new tab",
            onSelect: () => window.open(app.address!, "_blank", "noopener,noreferrer"),
          },
        ]
      : []),
    { label: "Details", onSelect: () => actions.onPopup("details") },
  ];
  return (
    <div className="build-stage">
      {/* One slim bar in place of the launcher's header: the app is the page. */}
      <header className="build-bar">
        <BrandMark compact />
        <a className="build-back" href="/">
          Applications
        </a>
        <div className="build-bar-title">
          <h1>{app.name}</h1>
          <span className={`status-badge ${STAGE_BADGE[app.stage]}`}>{STAGE_LABEL[app.stage]}</span>
          <span className="build-standing">{app.line}</span>
        </div>
        <div className="build-app-actions">
          {app.shown !== null && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => actions.onPopup("history")}
            >
              History
            </button>
          )}
          {/* For everyone who runs the app: how it is used, who it is shared with, what is
              behind it. Slice OS supplies it for every app. */}
          <button
            className="secondary-button"
            type="button"
            onClick={() => actions.onPopup("manage")}
          >
            Manage
          </button>
          {app.canShare && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => actions.onPopup("settings")}
            >
              Share
            </button>
          )}
          {app.stage === "preview" && app.preview !== null && app.canGoLive && (
            <button
              className="primary-button"
              type="button"
              disabled={busy}
              onClick={actions.onLive}
            >
              Make it live
            </button>
          )}
          <button
            className="secondary-button"
            type="button"
            aria-expanded={codeOpen}
            aria-controls="build-code"
            onClick={actions.onCode}
          >
            Code
          </button>
          <AppCardMenu name={app.name} items={more} />
        </div>
      </header>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="notice error-notice" role="alert">
          {error}
        </p>
      )}
      {newer !== null && (
        <p className="notice" role="status">
          This app now shows version {newer}, not the one you opened.{" "}
          <button className="text-button" type="button" onClick={actions.onRefresh}>
            Load version {newer}
          </button>{" "}
          Your unsaved changes will be dropped, so copy anything you want to keep first.
        </p>
      )}
      <div
        className="build-workspace"
        data-code={codeOpen ? "open" : "closed"}
        style={codeOpen ? ({ "--code-width": `${codeWidth}px` } as React.CSSProperties) : undefined}
      >
        <div className="build-app-pane">
          <Running
            app={app}
            saves={view.making?.saves === true}
            connected={connected}
            frame={frame}
            actions={actions}
          />
        </div>
        {codeOpen && (
          <>
            <Splitter width={codeWidth} onResize={actions.onResize} />
            <aside id="build-code" className="build-code-panel" aria-labelledby="build-code-title">
              <Code
                app={app}
                files={files}
                open={open}
                texts={texts}
                pending={pending}
                busy={busy}
                actions={actions}
              />
            </aside>
          </>
        )}
      </div>
      {popup}
    </div>
  );
}

/** Loads one app's membership view and files, and keeps them current while the page is open. */
export function WorkspaceView({ appId }: { appId: string }) {
  const [load, setLoad] = useState<BuildLoad>({ kind: "loading" });
  const [files, setFiles] = useState<WorkspaceFiles | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [texts, setTexts] = useState<Texts>({});
  const [pending, setPending] = useState<Pending>(NOTHING_PENDING);
  const [frame, setFrame] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [newer, setNewer] = useState<number | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeWidth, setCodeWidth] = useState(CODE_WIDTH);
  const [connected, setConnected] = useState<boolean | null>(null);
  // What the timer below reads, so it never works from a stale picture of the page.
  const now = useRef({ version: null as number | null, unsaved: false, busy: false });
  now.current = {
    version: files?.version ?? null,
    unsaved: unsavedCount(texts, pending) > 0,
    busy,
  };

  const failed = (e: unknown, fallback: string) =>
    setError(e instanceof Error && e.message ? e.message : fallback);

  /** The text of one file of the version being shown, fetched the first time it is opened. */
  const read = useCallback(
    async (path: string, version: number | null) => {
      try {
        const answer = await loadFiles(appId, path);
        // The app moved on between the list and this file: the timer below will catch up.
        if (answer.version !== version) return;
        const text = answer.contents[0]?.text ?? "";
        setTexts((before) =>
          path in before ? before : { ...before, [path]: { saved: text, now: text } },
        );
      } catch (e) {
        failed(e, "This file could not be loaded.");
      }
    },
    [appId],
  );

  /** Loads the version the app is at now and opens `wanted`, or its first screen. */
  const showCurrent = useCallback(
    async (wanted: string | null, keep: Texts = {}) => {
      const answer = await loadFiles(appId);
      const text = orderFiles(answer.files).filter((file) => file.text);
      const path = text.find((file) => file.path === wanted)?.path ?? text[0]?.path ?? null;
      setFiles(answer);
      setTexts(keep);
      setPending(NOTHING_PENDING);
      setOpen(path);
      setNewer(null);
      setFrame((count) => count + 1);
      if (path !== null && !(path in keep)) await read(path, answer.version);
      return answer;
    },
    [appId, read],
  );

  const start = useCallback(async () => {
    setError("");
    try {
      const view = await loadView();
      setLoad({ kind: "loaded", view });
      const app = "needsEnrollment" in view ? null : workspaceApp(view, appId);
      if (app && app.shown !== null) await showCurrent(null);
    } catch (e) {
      setLoad(
        (e instanceof MembershipRequestError && e.signedOut) ||
          (e instanceof WorkspaceRequestError && e.status === 401)
          ? { kind: "signed-out" }
          : { kind: "failed", message: "Check your connection, then try again." },
      );
    }
  }, [appId, showCurrent]);

  useEffect(() => {
    void start();
    let active = true;
    void loadConnections((input, init) => fetch(input, init)).then((response) => {
      // Told only when AI connections are switched on; otherwise the page says nothing of it.
      if (active && response?.enabled) setConnected(response.connections.length > 0);
    });
    return () => {
      active = false;
    };
  }, [start]);

  // While the page is in view, notice a version published elsewhere: by the person's AI, or by
  // someone else who works on the app. It is shown at once unless there are unsaved changes to lose.
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible" || now.current.busy) return;
      try {
        const view = await loadView();
        const app = "needsEnrollment" in view ? null : workspaceApp(view, appId);
        setLoad({ kind: "loaded", view });
        if (!app || app.shown === null || app.shown === now.current.version) return;
        if (now.current.unsaved) return setNewer(app.shown);
        await showCurrent(open);
        setNotice(`Version ${app.shown} was published. This page now shows it.`);
      } catch {
        // A check that fails says nothing: the next one tries again.
      }
    };
    const timer = setInterval(() => void check(), CHECK_MS);
    return () => clearInterval(timer);
  }, [appId, open, showCurrent]);

  // Leaving with unsaved changes asks first.
  const unsaved = unsavedCount(texts, pending) > 0;
  useEffect(() => {
    if (!unsaved) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);

  const view = load.kind === "loaded" && "me" in load.view ? load.view : null;
  const popup = useAppPopup({
    view,
    onView: (next) => {
      // An app deleted from its settings has no workspace left to show.
      const app = workspaceApp(next, appId);
      if (!app) return window.location.assign("/");
      setLoad({ kind: "loaded", view: next });
      // A version chosen in History is what this page shows next, unless that would lose
      // unsaved changes to the code; then it is offered, like a version published elsewhere.
      if (app.shown === null || app.shown === now.current.version) return;
      if (now.current.unsaved) return setNewer(app.shown);
      void showCurrent(open)
        .then(() => setNotice(`This page now shows version ${app.shown}.`))
        .catch((e: unknown) => failed(e, "This app's files could not be loaded."));
    },
    // Only the membership view: loading the files again would drop unsaved changes to the code.
    reload: () =>
      void loadView()
        .then((next) => setLoad({ kind: "loaded", view: next }))
        .catch(() => {}),
    here: true,
  });
  // "Manage this app" in an app's own frame leads here with ?open=manage: show Manage once the
  // page knows the person runs the app. The address then drops the request, so a reload or a
  // copied link shows the app and not the pop-up again.
  const asked = useRef(false);
  const runs = view?.apps.find((item) => item.id === appId)?.canEdit ?? false;
  const openManage = popup.open;
  useEffect(() => {
    if (asked.current || !view) return;
    asked.current = true;
    if (new URLSearchParams(window.location.search).get("open") !== "manage") return;
    window.history.replaceState(null, "", window.location.pathname);
    if (runs) openManage("manage", appId);
  }, [view, runs, appId, openManage]);

  const working = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await work();
    } catch (e) {
      failed(e, fallback);
    } finally {
      setBusy(false);
    }
  };

  const actions: Actions = {
    onOpen: (path) => {
      setOpen(path);
      if (path in pending.added) return;
      const file = files?.files.find((item) => item.path === path);
      if (file?.text && !(path in texts)) void read(path, files?.version ?? null);
    },
    onType: (text) => {
      if (open === null) return;
      // A file not saved yet keeps its text with it; a published one beside what was published.
      if (open in pending.added)
        return setPending((before) => ({
          ...before,
          added: { ...before.added, [open]: { text, size: new TextEncoder().encode(text).length } },
        }));
      setTexts((before) => ({ ...before, [open]: { ...before[open], now: text } }));
    },
    onUndo: () => {
      setPending(NOTHING_PENDING);
      setTexts((before) =>
        Object.fromEntries(
          Object.entries(before).map(([path, text]) => [path, { ...text, now: text.saved }]),
        ),
      );
      setOpen((was) => (was !== null && was in pending.added ? null : was));
    },
    onNewFile: (path) => {
      setPending((before) => ({
        added: { ...before.added, [path]: { text: "", size: 0 } },
        removed: before.removed.filter((other) => other !== path),
      }));
      setOpen(path);
      setCodeOpen(true);
    },
    onStart: () => {
      const name =
        load.kind === "loaded" && "me" in load.view ? workspaceApp(load.view, appId)?.name : "";
      const page = starterPage(name || "My app");
      setPending((before) =>
        "index.html" in before.added
          ? before
          : {
              ...before,
              added: {
                ...before.added,
                "index.html": { text: page, size: new TextEncoder().encode(page).length },
              },
            },
      );
      setOpen("index.html");
      setCodeOpen(true);
    },
    onPick: (picked) =>
      void working(async () => {
        const taken = [
          ...(files?.files.map((file) => file.path) ?? []),
          ...Object.keys(pending.added),
        ];
        const left: string[] = [];
        const added: Pending["added"] = {};
        for (const file of picked) {
          const path = pathFor(file.name, file.webkitRelativePath);
          const problem =
            pathProblem(path, taken) ??
            (file.size > MAX_ADDED_BYTES ? "It is larger than 512 KB." : null);
          if (problem) left.push(`${file.name}: ${problem}`);
          else added[path] = await readPicked(file, isTextPath(path));
        }
        const paths = Object.keys(added);
        if (paths.length) {
          setPending((before) => ({
            added: { ...before.added, ...added },
            removed: before.removed.filter((path) => !(path in added)),
          }));
          setOpen(
            paths.find((path) => path === "index.html") ?? paths.find(isTextPath) ?? paths[0],
          );
          setCodeOpen(true);
          setNotice(
            `${paths.length === 1 ? "1 file is" : `${paths.length} files are`} ready to add. Choose Save as preview to keep ${paths.length === 1 ? "it" : "them"}.`,
          );
        }
        if (left.length) setError(`Left out. ${left.join(" ")}`);
      }, "Those files could not be read."),
    onRemove: (path) => {
      setPending((before) => {
        const { [path]: dropped, ...added } = before.added;
        // A file that was only ever added here is simply dropped; a published one is removed
        // when the person saves.
        const published = files?.files.some((file) => file.path === path) ?? false;
        void dropped;
        return {
          added,
          removed: published ? [...new Set([...before.removed, path])] : before.removed,
        };
      });
      setOpen(null);
    },
    onKeep: (path) =>
      setPending((before) => ({
        ...before,
        removed: before.removed.filter((other) => other !== path),
      })),
    onSave: () =>
      void working(async () => {
        const base = files?.version ?? 0;
        try {
          const saved = await saveEdit(appId, base, saveBody(texts, pending));
          // What was typed is now what is saved; the new version's list replaces the old one.
          const kept: Texts = Object.fromEntries([
            ...Object.entries(texts)
              .filter(([path]) => !pending.removed.includes(path) && !(path in pending.added))
              .map(([path, text]) => [path, { saved: text.now, now: text.now }] as const),
            ...Object.entries(pending.added).flatMap(([path, file]) =>
              file.text === undefined
                ? []
                : [[path, { saved: file.text, now: file.text }] as const],
            ),
          ]);
          await showCurrent(open, kept);
          setLoad({ kind: "loaded", view: await loadView() });
          setNotice(
            `Saved as version ${saved.version}, a preview only this app's owners and editors see. Try it beside the code.`,
          );
        } catch (e) {
          // The app moved on while this person was typing: offer its new version.
          if (e instanceof WorkspaceRequestError && e.status === 409) {
            const latest = await loadView().catch(() => null);
            const app =
              latest && !("needsEnrollment" in latest) ? workspaceApp(latest, appId) : null;
            if (app?.shown != null && app.shown !== base) setNewer(app.shown);
          }
          throw e;
        }
      }, "Your changes could not be saved."),
    onLive: () =>
      void working(async () => {
        if (!view) return;
        const app = workspaceApp(view, appId);
        if (!app || app.preview === null) return;
        const next = await saveCommand(view.revision, {
          type: "memberapp.live",
          id: appId,
          version: app.preview,
        });
        setLoad({ kind: "loaded", view: next });
        setNotice(
          app.canShare
            ? "It is live. Choose Share when you are ready for other people to open it."
            : "It is live.",
        );
      }, "Unable to save changes."),
    onRefresh: () =>
      void working(async () => {
        await showCurrent(open);
        setLoad({ kind: "loaded", view: await loadView() });
      }, "This app's files could not be loaded."),
    onReloadFrame: () => setFrame((count) => count + 1),
    onCode: () => setCodeOpen((was) => !was),
    onResize: (width) => setCodeWidth(clampCodeWidth(width, window.innerWidth)),
    onPopup: (kind) => popup.open(kind, appId),
    reload: () => void start(),
  };

  return (
    <WorkspaceContent
      appId={appId}
      load={load}
      files={files}
      open={open}
      texts={texts}
      pending={pending}
      frame={frame}
      busy={busy}
      notice={notice}
      error={error}
      newer={newer}
      codeOpen={codeOpen}
      codeWidth={codeWidth}
      connected={connected}
      popup={popup.element}
      actions={actions}
    />
  );
}
