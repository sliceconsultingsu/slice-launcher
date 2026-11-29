"use client";
// The workspace for one app (docs/member-apps.md): its code on one side and the running app on
// the other. A person can read every file, change the text ones and save the result as a preview
// only the people who run the app see. Larger changes still go to their own AI; this page notices
// when it publishes and shows the new version.
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CopyField } from "../connect-ai/copy-field";
import { getAboutUrl } from "../lib/apps";
import { loadView, MembershipRequestError, saveCommand } from "../membership/membership-client";
import { SignInCard } from "../membership/sign-in-card";
import { STAGE_BADGE, type BuildLoad } from "./build-view";
import { briefFor, STAGE_LABEL, workspaceApp, type BuildApp } from "./model";
import { loadFiles, saveEdit, WorkspaceRequestError } from "./workspace-client";
import {
  changedPaths,
  changeRequestFor,
  describeFile,
  orderFiles,
  sizeOf,
  type Texts,
  type WorkspaceFiles,
} from "./workspace-model";

/** How often the page asks whether the app has a new version, while it is in view. */
const CHECK_MS = 15_000;

/**
 * What the app's own frame may do. It keeps its own address, so it signs in and calls its own
 * server as usual, but it cannot move the launcher's page somewhere else or open windows.
 */
const FRAME_RULES = "allow-scripts allow-same-origin allow-forms allow-downloads";

type Actions = {
  onOpen: (path: string) => void;
  onType: (text: string) => void;
  onSave: () => void;
  onUndo: () => void;
  onLive: () => void;
  /** Loads the version the app is at now, dropping anything unsaved. */
  onRefresh: () => void;
  onReloadFrame: () => void;
  reload: () => void;
};

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="account-card">
      <h1>{title}</h1>
      {children}
    </section>
  );
}

/** The files of the version being shown, and the one that is open. */
function Code({
  app,
  files,
  open,
  texts,
  busy,
  actions,
}: {
  app: BuildApp;
  files: WorkspaceFiles;
  open: string | null;
  texts: Texts;
  busy: boolean;
  actions: Actions;
}) {
  const listed = orderFiles(files.files);
  const changed = changedPaths(texts);
  const file = listed.find((item) => item.path === open) ?? null;
  const text = file ? texts[file.path] : undefined;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    actions.onSave();
  };
  return (
    <section className="build-pane build-code" aria-labelledby="build-code-title">
      <div className="build-pane-head">
        <h2 id="build-code-title">Code</h2>
        <p className="field-note">
          Version {files.version}
          {files.by ? `, ${files.byHand ? "changed by hand by" : "published by"} ${files.by}` : ""}
        </p>
      </div>
      <div className="build-code-body">
        <ul className="build-files" aria-label="Files">
          {listed.map((item) => (
            <li key={item.path}>
              <button
                type="button"
                aria-pressed={item.path === open}
                onClick={() => actions.onOpen(item.path)}
              >
                <span className="build-file-name">{item.path}</span>
                <span className="build-file-note">
                  {describeFile(item.path)}
                  {changed.includes(item.path) ? ". Changed, not saved" : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {file === null ? (
          <p className="build-editor-form">Choose a file to read it.</p>
        ) : !file.text ? (
          <div className="build-editor-form">
            <p>
              <strong>{file.path}</strong> is not text
              {file.size === null ? "" : ` (${sizeOf(file.size)})`}, so it cannot be read or changed
              here. Ask your AI to replace it.
            </p>
          </div>
        ) : text === undefined ? (
          <p className="build-editor-form" role="status">
            Loading {file.path}…
          </p>
        ) : (
          <form className="build-editor-form" onSubmit={submit}>
            <label htmlFor="build-editor">
              <span className="build-file-name">{file.path}</span>{" "}
              <span className="field-note">{describeFile(file.path)}</span>
            </label>
            <textarea
              id="build-editor"
              className="build-editor"
              value={text.now}
              onChange={(event) => actions.onType(event.target.value)}
              spellCheck={false}
              autoCapitalize="none"
              autoCorrect="off"
              wrap="off"
            />
            <div className="build-app-actions">
              <button
                className="primary-button"
                type="submit"
                disabled={busy || changed.length === 0}
              >
                Save as preview
              </button>
              <button
                className="secondary-button"
                type="button"
                disabled={busy || changed.length === 0}
                onClick={actions.onUndo}
              >
                Undo my changes
              </button>
            </div>
            <p className="field-note">
              {changed.length === 0
                ? "Change the text, then save. "
                : `${changed.length === 1 ? "1 file" : `${changed.length} files`} changed and not saved. `}
              A save is a preview only the people who run {app.name} see. Everyone else keeps what
              is live until you choose Make it live.
            </p>
          </form>
        )}
      </div>
    </section>
  );
}

/** The app itself, at its own address, as the people who run it see it. */
function Running({
  app,
  files,
  frame,
  actions,
}: {
  app: BuildApp;
  files: WorkspaceFiles;
  frame: number;
  actions: Actions;
}) {
  const showing = app.address !== null && app.stage !== "offline";
  return (
    <section className="build-pane build-preview" aria-labelledby="build-preview-title">
      <div className="build-pane-head">
        <h2 id="build-preview-title">App</h2>
        <p className="field-note">
          Version {files.version}
          {app.stage === "preview" ? ", the preview" : ""}, as you see it
        </p>
        {showing && (
          <button className="secondary-button" type="button" onClick={actions.onReloadFrame}>
            Reload<span className="sr-only"> the app</span>
          </button>
        )}
      </div>
      {showing ? (
        <>
          {/* A new key loads the frame again: after a save, and when Reload is chosen. */}
          <iframe
            key={frame}
            className="build-frame"
            title={`${app.name}, running`}
            src={app.address!}
            sandbox={FRAME_RULES}
          />
          <p className="field-note">
            Nothing here, or a pop-up question that does not appear?{" "}
            <a href={app.address!} target="_blank" rel="noreferrer">
              Open {app.name} in a new tab
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            .
          </p>
        </>
      ) : (
        <p className="notice">
          {app.name} is offline, so there is nothing to show. Its code is still here: save a change
          to make a preview, or put a version live from its page.
        </p>
      )}
    </section>
  );
}

export function WorkspaceContent({
  appId,
  load,
  files = null,
  open = null,
  texts = {},
  frame = 0,
  busy = false,
  notice = "",
  error = "",
  newer = null,
  actions,
}: {
  appId: string;
  load: BuildLoad;
  files?: WorkspaceFiles | null;
  open?: string | null;
  texts?: Texts;
  /** Counts up each time the running app should be loaded again. */
  frame?: number;
  busy?: boolean;
  notice?: string;
  error?: string;
  /** A version newer than the one shown, which the page has not loaded yet. */
  newer?: number | null;
  actions: Actions;
}) {
  if (load.kind === "loading") return <p role="status">Loading this app…</p>;
  if (load.kind === "signed-out") return <SignInCard error={null} />;
  if (load.kind === "failed")
    return (
      <Message title="Build">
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
  if (!app || "needsEnrollment" in view)
    return (
      <Message title="App not found">
        <p>There is no app here that you run. Your own apps are on the Build page.</p>
        <a className="primary-button" href="/build">
          Go to Build
        </a>
      </Message>
    );
  // One slim bar in place of the launcher's header: the workspace is the page.
  const head = (
    <>
      <header className="build-bar">
        <a className="build-back" href="/build">
          All your apps
        </a>
        <div className="build-bar-title">
          <h1>{app.name}</h1>
          <span className={`status-badge ${STAGE_BADGE[app.stage]}`}>{STAGE_LABEL[app.stage]}</span>
          <span className="build-standing">{app.line}</span>
        </div>
        <div className="build-app-actions">
          <a className="secondary-button" href={getAboutUrl(app)}>
            {app.stage === "live" ? "Share" : "Details"}
          </a>
          {app.stage === "preview" && app.preview !== null && (
            <button
              className="primary-button"
              type="button"
              disabled={busy}
              onClick={actions.onLive}
            >
              Make it live
            </button>
          )}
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
          Version {newer} has been published since you opened this page.{" "}
          <button className="text-button" type="button" onClick={actions.onRefresh}>
            Load version {newer}
          </button>{" "}
          Your unsaved changes will be dropped, so copy anything you want to keep first.
        </p>
      )}
    </>
  );
  if (app.shown === null)
    return (
      <>
        {head}
        <section className="account-card">
          <h2>Nothing to show yet</h2>
          <p>
            {app.name} has no version yet. Copy this brief into your AI app; when it publishes a
            first preview, the code and the app appear here.
          </p>
          <CopyField
            id={`brief-${app.id}`}
            label="Paste this into your AI app"
            value={briefFor(app, { saves: view.making?.saves === true })}
            buttonLabel={`Copy the brief for ${app.name}`}
            multiline
          />
        </section>
      </>
    );
  if (!files || files.version === null)
    return (
      <>
        {head}
        <p role="status">Loading the code…</p>
      </>
    );
  return (
    <>
      {/* The bar and the two panes fill the window; the message for an AI sits below it. */}
      <div className="build-stage">
        {head}
        <div className="build-workspace">
          <Code app={app} files={files} open={open} texts={texts} busy={busy} actions={actions} />
          <Running app={app} files={files} frame={frame} actions={actions} />
        </div>
      </div>
      <details className="build-brief">
        <summary>Ask your AI for a bigger change</summary>
        <p className="field-note">
          Changing a word, a color or a number is quick to do here. For a new screen or a new
          feature, give this to your AI and finish the last line. This page shows what it publishes.
        </p>
        <CopyField
          id={`change-${app.id}`}
          label="Paste this into your AI app"
          value={changeRequestFor(app)}
          buttonLabel={`Copy the message about ${app.name}`}
          multiline
        />
      </details>
    </>
  );
}

/** Loads one app's membership view and files, and keeps them current while the page is open. */
export function WorkspaceView({ appId }: { appId: string }) {
  const [load, setLoad] = useState<BuildLoad>({ kind: "loading" });
  const [files, setFiles] = useState<WorkspaceFiles | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [texts, setTexts] = useState<Texts>({});
  const [frame, setFrame] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [newer, setNewer] = useState<number | null>(null);
  // What the timer below reads, so it never works from a stale picture of the page.
  const now = useRef({ version: null as number | null, unsaved: false, busy: false });
  now.current = {
    version: files?.version ?? null,
    unsaved: changedPaths(texts).length > 0,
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
          : { kind: "failed", message: "This app could not be loaded." },
      );
    }
  }, [appId, showCurrent]);

  useEffect(() => {
    void start();
  }, [start]);

  // While the page is in view, notice a version published elsewhere: by the person's AI, or by
  // someone else who runs the app. It is shown at once unless there are unsaved changes to lose.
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
  const unsaved = changedPaths(texts).length > 0;
  useEffect(() => {
    if (!unsaved) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);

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
      const file = files?.files.find((item) => item.path === path);
      if (file?.text && !(path in texts)) void read(path, files?.version ?? null);
    },
    onType: (text) => {
      if (open === null) return;
      setTexts((before) => ({ ...before, [open]: { ...before[open], now: text } }));
    },
    onUndo: () =>
      setTexts((before) =>
        Object.fromEntries(
          Object.entries(before).map(([path, text]) => [path, { ...text, now: text.saved }]),
        ),
      ),
    onSave: () =>
      void working(async () => {
        if (!files || files.version === null) return;
        const changes = changedPaths(texts).map((path) => ({ path, text: texts[path].now }));
        try {
          const saved = await saveEdit(appId, files.version, changes);
          // What was typed is now what is saved; the new version's list replaces the old one.
          const kept = Object.fromEntries(
            Object.entries(texts).map(([path, text]) => [path, { saved: text.now, now: text.now }]),
          );
          await showCurrent(open, kept);
          setLoad({ kind: "loaded", view: await loadView() });
          setNotice(
            `Saved as version ${saved.version}, a preview only the people who run this app see. Try it on the right, then choose Make it live.`,
          );
        } catch (e) {
          // The app moved on while this person was typing: offer its new version.
          if (e instanceof WorkspaceRequestError && e.status === 409) {
            const view = await loadView().catch(() => null);
            const app = view && !("needsEnrollment" in view) ? workspaceApp(view, appId) : null;
            if (app?.shown != null && app.shown !== files.version) setNewer(app.shown);
          }
          throw e;
        }
      }, "Your changes could not be saved."),
    onLive: () =>
      void working(async () => {
        if (load.kind !== "loaded" || !("me" in load.view)) return;
        const app = workspaceApp(load.view, appId);
        if (!app || app.preview === null) return;
        const view = await saveCommand(load.view.revision, {
          type: "memberapp.live",
          id: appId,
          version: app.preview,
        });
        setLoad({ kind: "loaded", view });
        setNotice("It is live. Share it from its page when you are ready.");
      }, "Unable to save changes."),
    onRefresh: () =>
      void working(async () => {
        await showCurrent(open);
        setLoad({ kind: "loaded", view: await loadView() });
      }, "This app's files could not be loaded."),
    onReloadFrame: () => setFrame((count) => count + 1),
    reload: () => void start(),
  };

  return (
    <WorkspaceContent
      appId={appId}
      load={load}
      files={files}
      open={open}
      texts={texts}
      frame={frame}
      busy={busy}
      notice={notice}
      error={error}
      newer={newer}
      actions={actions}
    />
  );
}
