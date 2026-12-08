"use client";
// A skill's page (docs/skills.md): what the skill tells an AI to do and the material it brings,
// organized so a person can read it. It fills the window under one slim bar, as an app's
// workspace does. The server decides what anyone may see or change, on every request; this page
// only shows it.
//
// Everything here was written by a member, so nothing of it is rendered as HTML: Markdown goes
// through a renderer that leaves raw HTML out, other text is shown as characters, and only a
// picture is ever put in an image.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Markdown from "react-markdown";
import { loadConnections } from "../ai-connections/connected-apps";
import { sizeOf } from "../build/workspace-model";
import { CopyField } from "../connect-ai/copy-field";
import { AppCardMenu, type AppCardMenuItem } from "../lib/app-card-menu";
import type { AppPopupKind } from "../lib/app-grid-view";
import { useAppPopup } from "../lib/app-popup-state";
import { BrandMark } from "../lib/brand-mark";
import type { AppOwner, View } from "../membership/contracts";
import { loadView, MembershipRequestError, saveCommand } from "../membership/membership-client";
import { OwnerChips } from "../people/owner-chips";
import { ownersOf } from "../people/owners";
import { SignInCard } from "../membership/sign-in-card";
import { addressWithFolder } from "../lib/skill-folder-view";
import type { SkillPage } from "./contracts";
import {
  changeFiles,
  downloadUrl,
  fileUrl,
  loadSkill,
  loadText,
  saveSkillEdit,
  SkillRequestError,
} from "./page-client";
import {
  groupFiles,
  skillBrief,
  standing,
  standingBadge,
  type LabelledFile,
  mediaNote,
  ADD_FOLDERS,
  planAdd,
  starterSkill,
  type AddFolder,
  type AddItem,
} from "./page-model";
import { INSTRUCTIONS_PATH } from "./rules";

/** How often the page asks whether the skill has a new version, while it is in view. */
const CHECK_MS = 15_000;

/** What is chosen in place of a file when every picture is being browsed. */
export const MEDIA = "*media";

export type SkillLoad =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "failed"; message: string }
  /** Nothing for this person here: no such skill for them, or it is offline. */
  | { kind: "missing"; message: string }
  | { kind: "loaded"; page: SkillPage };

type Actions = {
  onSelect: (path: string) => void;
  onEdit: () => void;
  onType: (text: string) => void;
  onCancel: () => void;
  onSave: () => void;
  onLive: () => void;
  onAdd: (add: boolean) => void;
  onPopup: (kind: AppPopupKind) => void;
  /** Shows the newer version, giving up what is being typed. */
  onShowNewer: () => void;
  /** Files chosen on the person's computer, to be added. */
  onPick: (files: File[]) => void;
  /** The group one of the chosen files goes in. */
  onFolder: (index: number, folder: AddFolder) => void;
  onAddFiles: () => void;
  onCancelAdd: () => void;
  onRemove: (path: string) => void;
  /** Starts writing a new file by hand: the skill's instructions, or any other text file. */
  onWrite: (what: "instructions" | "file") => void;
  /** What is being written by hand, as it changes. */
  onWriting: (next: Partial<Writing>) => void;
  onSaveWriting: () => void;
  onCancelWriting: () => void;
  reload: () => void;
};

/** A text file a person is writing by hand that the skill does not have yet. */
export type Writing = {
  /** Its name, such as "checklist.md". The instructions are always SKILL.md. */
  name: string;
  text: string;
  /** The group it goes in; left out, the one its name suggests. */
  folder?: AddFolder;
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

/** A file's ending, for the tile of a document: "PPTX". */
const endingOf = (path: string) => path.slice(path.lastIndexOf(".") + 1).toUpperCase();

/**
 * Every picture and document of the skill. A picture is shown and opens at full size; a document
 * is a tile with its kind on it, because Slice OS never opens one.
 */
function MediaGrid({
  skillId,
  version,
  media,
  onSelect,
}: {
  skillId: string;
  version: number;
  media: readonly LabelledFile[];
  onSelect: (path: string) => void;
}) {
  return (
    <ul className="skill-media">
      {media.map((file) => (
        <li key={file.path}>
          <button type="button" onClick={() => onSelect(file.path)}>
            {file.kind === "picture" ? (
              // A picture a member uploaded: shown as an image and nothing else.
              <img src={fileUrl(skillId, file.path, version)} alt={file.label} loading="lazy" />
            ) : (
              <span className="skill-media-document" aria-hidden="true">
                {endingOf(file.path)}
              </span>
            )}
            <span>
              {file.label}
              {file.kind === "document" && <span className="sr-only"> (a document)</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * An empty skill: the one line that hands it to its maker's AI, and the ways to build it by hand
 * instead.
 */
function Blank({
  skillId,
  connected,
  onPick,
  onWrite,
}: {
  skillId: string;
  connected: boolean | null;
  /** Both left out for someone who may not change the skill. */
  onPick?: (files: File[]) => void;
  onWrite?: () => void;
}) {
  return (
    <div className="build-blank">
      <section className="account-card build-blank-card" aria-labelledby="skill-blank-title">
        <h2 id="skill-blank-title">Nothing here yet</h2>
        <h3>Build it with your AI</h3>
        <p>Paste this into your AI. What it builds appears here on its own.</p>
        {connected === false && (
          <p className="notice">
            Your AI is not connected to Slice yet, so it cannot build here.{" "}
            <a href="/connect-ai">Connect your AI</a> first, then come back.
          </p>
        )}
        <CopyField
          id={`brief-${skillId}`}
          label="Message for your AI"
          value={skillBrief({ id: skillId })}
          buttonLabel="Copy the message"
          multiline
          rows={2}
        />
        {onPick && onWrite && (
          <>
            <h3>Or build it by hand</h3>
            <p>
              Write its instructions here, or bring its files from your computer, starting with
              SKILL.md. You can do both, and still hand it to your AI later.
            </p>
            <div className="build-blank-actions">
              <button className="secondary-button" type="button" onClick={onWrite}>
                Write the instructions
              </button>
              <label className="secondary-button">
                Add files
                <input
                  className="sr-only"
                  type="file"
                  multiple
                  onChange={(event) => {
                    const picked = [...(event.target.files ?? [])];
                    event.target.value = "";
                    if (picked.length) onPick(picked);
                  }}
                />
              </label>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/** A new text file being written by hand: its name, the group it goes in, and its text. */
function WritePanel({
  writing,
  plan,
  busy,
  starting,
  actions,
}: {
  writing: Writing;
  /** Where the file would go, or why it cannot be added; null until it has a name. */
  plan: AddItem | null;
  busy: boolean;
  /** Whether the skill has no version yet, so this is its instructions. */
  starting: boolean;
  actions: Actions;
}) {
  const instructions = writing.name === INSTRUCTIONS_PATH;
  const ready = plan !== null && !plan.problem && writing.text.trim() !== "";
  return (
    <form
      className="skill-editor skill-writing"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) actions.onSaveWriting();
      }}
    >
      <h2 id="skill-file-title">{instructions ? "Write the instructions" : "New file"}</h2>
      {instructions ? (
        <p className="field-note">
          SKILL.md is what an AI reads first. Keep the first lines as they are laid out: a name and
          a one-line description between the two rows of dashes. Write the instructions under them.
        </p>
      ) : (
        <div className="skill-writing-fields">
          <label>
            <span>Name</span>
            <input
              value={writing.name}
              placeholder="checklist.md"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              aria-describedby="skill-writing-note"
              onChange={(event) => actions.onWriting({ name: event.target.value })}
            />
          </label>
          <label>
            <span>Group</span>
            <select
              value={plan?.folder ?? writing.folder ?? "references"}
              onChange={(event) => actions.onWriting({ folder: event.target.value as AddFolder })}
            >
              {ADD_FOLDERS.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.title}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {!instructions && (
        <p className="field-note" id="skill-writing-note">
          {plan === null ? (
            "End the name in .md, .txt, .csv or .json. To add a picture or a document, choose Add files."
          ) : plan.problem ? (
            `It cannot be added: ${plan.problem}`
          ) : (
            <>
              Saved as <code>{plan.path}</code>.{plan.replaces && " Replaces the file there now."}
            </>
          )}
        </p>
      )}
      <label className="sr-only" htmlFor="skill-writing-text">
        {instructions ? "The instructions" : "The text of the new file"}
      </label>
      <textarea
        id="skill-writing-text"
        value={writing.text}
        spellCheck={false}
        onChange={(event) => actions.onWriting({ text: event.target.value })}
      />
      <div className="manage-actions">
        <button className="primary-button" type="submit" disabled={busy || !ready}>
          Save as preview
        </button>
        <button className="secondary-button" type="button" onClick={actions.onCancelWriting}>
          Cancel
        </button>
      </div>
      <p className="field-note">
        {starting
          ? "Saving makes the skill's first version, a preview only its owners and editors are shown, until you choose Make it live."
          : "Saving makes a new version only this skill's owners and editors are shown. Everyone else, and their AI, keeps what is live."}
      </p>
    </form>
  );
}

/** The files a person chose to add: where each would go, and the ones left out, before saving. */
function AddPanel({
  adding,
  busy,
  starting,
  actions,
}: {
  adding: readonly AddItem[];
  busy: boolean;
  /** Whether the skill has no version yet, so what is added must include its instructions. */
  starting: boolean;
  actions: Actions;
}) {
  const count = adding.filter((item) => !item.problem).length;
  const missing =
    starting && !adding.some((item) => item.path === INSTRUCTIONS_PATH && !item.problem);
  return (
    <>
      <h2 id="skill-file-title">Add files</h2>
      <p className="field-note">
        They are saved as a preview. Everyone else, and their AI, keeps what is live until you
        choose Make it live.
      </p>
      <ul className="skill-add-list">
        {adding.map((item, index) => (
          <li key={`${index}:${item.name}`}>
            <p>
              <strong>{item.name}</strong> <span className="field-note">{sizeOf(item.size)}</span>
            </p>
            {item.problem ? (
              <p className="skill-add-problem">Left out: {item.problem}</p>
            ) : (
              <>
                {/* The instructions are not in a group. */}
                {item.path !== INSTRUCTIONS_PATH && (
                  <label>
                    <span>Group</span>
                    <select
                      value={item.folder}
                      onChange={(event) => actions.onFolder(index, event.target.value as AddFolder)}
                    >
                      {ADD_FOLDERS.map((folder) => (
                        <option key={folder.id} value={folder.id}>
                          {folder.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p className="field-note">
                  Saved as <code>{item.path}</code>.
                  {item.replaces && " Replaces the file there now."}
                </p>
              </>
            )}
          </li>
        ))}
      </ul>
      {missing && (
        <p className="notice">
          A skill starts with a SKILL.md: three lines of front matter with its name and description,
          then its instructions. Add one with these files, or ask your AI to write it.
        </p>
      )}
      <div className="manage-actions">
        <button
          className="primary-button"
          type="button"
          disabled={busy || count === 0 || missing}
          onClick={actions.onAddFiles}
        >
          {count === 0
            ? "Add as a preview"
            : `Add ${count} ${count === 1 ? "file" : "files"} as a preview`}
        </button>
        <button className="secondary-button" type="button" onClick={actions.onCancelAdd}>
          Cancel
        </button>
      </div>
    </>
  );
}

export function SkillContent({
  skillId,
  load,
  selected = INSTRUCTIONS_PATH,
  text = null,
  draft = null,
  busy = false,
  notice = "",
  error = "",
  newer = null,
  connected = null,
  adding = null,
  writing = null,
  popup = null,
  owners = [],
  folder = null,
  actions,
}: {
  skillId: string;
  load: SkillLoad;
  /** The file being shown, or MEDIA for every picture. */
  selected?: string;
  /** The text of the chosen file, or null while it is loading. */
  text?: string | null;
  /** What is being typed into the chosen file, or null when it is not being edited. */
  draft?: string | null;
  busy?: boolean;
  notice?: string;
  error?: string;
  /** A version newer than the one shown, published while something was being typed. */
  newer?: number | null;
  /** Whether this person has an AI app connected; null while unknown or when it cannot be told. */
  connected?: boolean | null;
  /** The skill's Details, History or Settings, when one is open. */
  /** What adding the files a person chose would do, while they decide; null when not adding. */
  adding?: readonly AddItem[] | null;
  /** A new text file being written by hand; null when none is. */
  writing?: Writing | null;
  popup?: ReactNode;
  /** The skill's owners, as far as this person was told who they are; shown beside its name. */
  owners?: readonly AppOwner[];
  /** The folder the skill is filed in, so the way back returns to it. */
  folder?: string | null;
  actions: Actions;
}) {
  if (load.kind === "loading")
    return (
      <div className="build-message">
        <p role="status">Loading this skill…</p>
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
      <Message title="This skill could not be loaded">
        <p className="notice error-notice" role="alert">
          {load.message}
        </p>
        <button className="secondary-button" type="button" onClick={actions.reload}>
          Try again
        </button>
      </Message>
    );
  if (load.kind === "missing")
    return (
      <Message title="Skill">
        <p>{load.message}</p>
        <a className="primary-button" href="/">
          Go to Slice OS
        </a>
      </Message>
    );
  const { page } = load;
  // Whoever may change the skill: its owners and editors, and Slice's admins.
  const runs = page.role === "owner" || page.role === "editor" || page.canManage;
  const previewing = page.previewVersion !== null && page.version === page.previewVersion;
  // An editor puts a version live once something is; only an owner does while nothing is.
  const canGoLive = runs && previewing && (page.canManage || page.liveVersion !== null);
  const groups = groupFiles(page.files);
  const all = groups.flatMap((group) => group.files);
  // What is looked at or handed over, not read: pictures and documents.
  const media = all.filter((file) => file.kind !== "text");
  const file = all.find((item) => item.path === selected) ?? null;
  const more: AppCardMenuItem[] = [
    ...(page.liveVersion !== null
      ? [{ label: "Download", onSelect: () => window.location.assign(downloadUrl(skillId)) }]
      : []),
    { label: "Details", onSelect: () => actions.onPopup("details") },
  ];
  const editing = draft !== null && file?.kind === "text";
  // Where what is being written would go, worked out as a file brought from a computer is.
  const plan =
    writing && writing.name.trim()
      ? (planAdd(
          [{ name: writing.name.trim(), size: new TextEncoder().encode(writing.text).length }],
          page.files,
          writing.folder ? { 0: writing.folder } : {},
        )[0] ?? null)
      : null;
  return (
    <div className="build-stage skill-stage">
      {/* One slim bar in place of Slice OS's header: the skill is the page. */}
      <header className="build-bar">
        <BrandMark compact />
        <a
          className="build-back"
          href={addressWithFolder({ pathname: "/", search: "", hash: "" }, folder)}
        >
          Applications
        </a>
        <div className="build-bar-title">
          <h1>{page.name}</h1>
          <span className={`status-badge ${standingBadge(page)}`}>{standing(page)}</span>
          <OwnerChips owners={owners} app={page.name} kind="skill" />
        </div>
        <div className="build-app-actions">
          {runs && page.version > 0 && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => actions.onPopup("history")}
            >
              History
            </button>
          )}
          {page.canManage && (
            <button
              className="secondary-button"
              type="button"
              onClick={() => actions.onPopup("settings")}
            >
              Share
            </button>
          )}
          {canGoLive && (
            <button
              className="primary-button"
              type="button"
              disabled={busy}
              onClick={actions.onLive}
            >
              Make it live
            </button>
          )}
          {/* A skill's owners and editors need not add it: their AI can always read it. */}
          {!runs &&
            (page.added ? (
              <>
                <span className="status-badge status-active">Added to your AI</span>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => actions.onAdd(false)}
                >
                  Remove
                </button>
              </>
            ) : (
              <button
                className="primary-button"
                type="button"
                disabled={busy}
                onClick={() => actions.onAdd(true)}
              >
                Add to your AI
              </button>
            ))}
          <AppCardMenu name={page.name} items={more} />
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
        <div className="notice" role="status">
          <p>Version {newer} was published while you were editing.</p>
          <button className="secondary-button" type="button" onClick={actions.onShowNewer}>
            Show version {newer} and lose what I typed
          </button>
        </div>
      )}
      {page.version === 0 ? (
        adding || writing ? (
          <div className="skill-body skill-body-start">
            <section className="skill-file" aria-labelledby="skill-file-title">
              {adding ? (
                <AddPanel adding={adding} busy={busy} starting actions={actions} />
              ) : (
                <WritePanel writing={writing!} plan={plan} busy={busy} starting actions={actions} />
              )}
            </section>
          </div>
        ) : (
          <Blank
            skillId={skillId}
            connected={connected}
            onPick={runs ? actions.onPick : undefined}
            onWrite={runs ? () => actions.onWrite("instructions") : undefined}
          />
        )
      ) : (
        <div className="skill-body">
          <nav className="skill-files" aria-label="What this skill holds">
            {groups.map((group) => (
              <div key={group.id}>
                <h2>
                  {group.title}
                  {group.id !== "instructions" && (
                    <>
                      {" "}
                      <span className="app-tab-count">{group.files.length}</span>
                    </>
                  )}
                </h2>
                {group.id === "media" ? (
                  <button
                    type="button"
                    aria-current={
                      selected === MEDIA || file?.group === "media" ? "true" : undefined
                    }
                    onClick={() => actions.onSelect(MEDIA)}
                  >
                    Browse all media
                  </button>
                ) : (
                  group.files.map((item) => (
                    <button
                      key={item.path}
                      type="button"
                      aria-current={item.path === selected ? "true" : undefined}
                      onClick={() => actions.onSelect(item.path)}
                    >
                      {item.label}
                    </button>
                  ))
                )}
              </div>
            ))}
            {runs && (
              <button
                className="secondary-button skill-add"
                type="button"
                onClick={() => actions.onWrite("file")}
              >
                New file
              </button>
            )}
            {runs && (
              <label className="secondary-button skill-add">
                Add files
                <input
                  className="sr-only"
                  type="file"
                  multiple
                  onChange={(event) => {
                    const picked = [...(event.target.files ?? [])];
                    // So choosing the same file again is still a change.
                    event.target.value = "";
                    if (picked.length) actions.onPick(picked);
                  }}
                />
              </label>
            )}
          </nav>
          <section className="skill-file" aria-labelledby="skill-file-title">
            {adding ? (
              <AddPanel adding={adding} busy={busy} starting={false} actions={actions} />
            ) : writing ? (
              <WritePanel
                writing={writing}
                plan={plan}
                busy={busy}
                starting={false}
                actions={actions}
              />
            ) : selected === MEDIA || !file ? (
              <>
                <h2 id="skill-file-title">Media</h2>
                <p className="field-note">{mediaNote(media)}, as the instructions use them.</p>
                <MediaGrid
                  skillId={skillId}
                  version={page.version}
                  media={media}
                  onSelect={actions.onSelect}
                />
              </>
            ) : (
              <>
                <div className="skill-file-head">
                  <div>
                    <h2 id="skill-file-title">{file.label}</h2>
                    <p className="field-note">
                      {file.path} · {sizeOf(file.size)}
                      {file.path === INSTRUCTIONS_PATH && " · What an AI reads first"}
                    </p>
                  </div>
                  {runs && !editing && (
                    <div className="skill-file-actions">
                      {file.kind === "text" && (
                        <button
                          className="secondary-button"
                          type="button"
                          disabled={text === null}
                          onClick={actions.onEdit}
                        >
                          Edit
                        </button>
                      )}
                      {/* The instructions are changed, never removed. */}
                      {file.path !== INSTRUCTIONS_PATH && (
                        <button
                          className="secondary-button"
                          type="button"
                          disabled={busy}
                          onClick={() => actions.onRemove(file.path)}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {file.kind === "picture" ? (
                  <figure className="skill-picture">
                    <img src={fileUrl(skillId, file.path, page.version)} alt={file.label} />
                  </figure>
                ) : file.kind === "document" ? (
                  <div className="skill-document">
                    <p>
                      A document is kept as it is. Slice OS does not open it, and an AI is handed it
                      to work from.
                    </p>
                    <a
                      className="secondary-button"
                      href={fileUrl(skillId, file.path, page.version)}
                    >
                      Download
                    </a>
                  </div>
                ) : editing ? (
                  <form
                    className="skill-editor"
                    onSubmit={(event) => {
                      event.preventDefault();
                      actions.onSave();
                    }}
                  >
                    <label className="sr-only" htmlFor="skill-editor-text">
                      {file.label}
                    </label>
                    <textarea
                      id="skill-editor-text"
                      value={draft ?? ""}
                      spellCheck={false}
                      onChange={(event) => actions.onType(event.target.value)}
                    />
                    <div className="manage-actions">
                      <button className="primary-button" type="submit" disabled={busy}>
                        Save as preview
                      </button>
                      <button className="secondary-button" type="button" onClick={actions.onCancel}>
                        Cancel
                      </button>
                    </div>
                    <p className="field-note">
                      Saving makes a new version only this skill&apos;s owners and editors are
                      shown. Everyone else, and their AI, keeps what is live.
                    </p>
                  </form>
                ) : file.path === INSTRUCTIONS_PATH ? (
                  <>
                    <article className="guide-content">
                      {/* Raw HTML is never rendered; react-markdown also strips unsafe link protocols. */}
                      <Markdown skipHtml>{page.instructions}</Markdown>
                    </article>
                    {media.length > 0 && (
                      <>
                        <h3 className="skill-media-title">Media</h3>
                        <MediaGrid
                          skillId={skillId}
                          version={page.version}
                          media={media}
                          onSelect={actions.onSelect}
                        />
                      </>
                    )}
                  </>
                ) : text === null ? (
                  <p role="status">Loading this file…</p>
                ) : file.path.toLowerCase().endsWith(".md") ? (
                  <article className="guide-content">
                    <Markdown skipHtml>{text}</Markdown>
                  </article>
                ) : (
                  <pre className="skill-plain">{text}</pre>
                )}
              </>
            )}
          </section>
        </div>
      )}
      {popup}
    </div>
  );
}

const NOT_FOUND =
  "There is no skill here that you can open. If someone sent you this link, ask them to add you to the skill.";

/** Loads the signed-in person's skill and shows its page. */
export function SkillView({ skillId }: { skillId: string }) {
  const [load, setLoad] = useState<SkillLoad>({ kind: "loading" });
  const [view, setView] = useState<View | null>(null);
  const [selected, setSelected] = useState<string>(INSTRUCTIONS_PATH);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [newer, setNewer] = useState<number | null>(null);
  const [connected, setConnected] = useState<boolean | null>(null);
  // Files chosen on the person's computer and not yet added, and the group picked for each.
  const [picked, setPicked] = useState<File[] | null>(null);
  const [folders, setFolders] = useState<Record<number, AddFolder>>({});
  // A new text file being written here by hand, before the skill has it.
  const [writing, setWriting] = useState<Writing | null>(null);
  const page = load.kind === "loaded" ? load.page : null;
  // What the timer below reads, so it never works from a stale picture of the page.
  const now = useRef({ version: null as number | null, typing: false, busy: false });
  // Something a newer version must not sweep away: text being typed, or files chosen to add.
  now.current = {
    version: page?.version ?? null,
    typing: draft !== null || picked !== null || writing !== null,
    busy,
  };

  const failed = (e: unknown, fallback: string) =>
    setError(e instanceof Error && e.message ? e.message : fallback);

  /** Shows the version the skill is at now, dropping the text read from the one before. */
  const show = useCallback((next: SkillPage) => {
    setLoad({ kind: "loaded", page: next });
    if (next.version !== now.current.version) {
      setTexts({});
      setDraft(null);
      setNewer(null);
      setSelected((was) =>
        was === MEDIA || next.files.some((file) => file.path === was) ? was : INSTRUCTIONS_PATH,
      );
    }
  }, []);

  const start = useCallback(async () => {
    setError("");
    try {
      const membership = await loadView();
      if ("needsEnrollment" in membership) {
        setLoad({ kind: "missing", message: "Finish joining Slice first, on your account page." });
        return;
      }
      setView(membership);
      show(await loadSkill(skillId));
    } catch (e) {
      if (
        (e instanceof MembershipRequestError && e.signedOut) ||
        (e instanceof SkillRequestError && e.status === 401)
      )
        setLoad({ kind: "signed-out" });
      else if (e instanceof SkillRequestError && (e.status === 404 || e.status === 409))
        setLoad({ kind: "missing", message: e.status === 404 ? NOT_FOUND : e.message });
      else setLoad({ kind: "failed", message: "Check your connection, then try again." });
    }
  }, [skillId, show]);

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

  // The text of the chosen file, read the first time it is opened.
  const version = page?.version ?? null;
  const chosen = page?.files.find((file) => file.path === selected) ?? null;
  const wanted =
    chosen && chosen.kind === "text" && version && !(chosen.path in texts) ? chosen.path : null;
  useEffect(() => {
    if (!wanted || !version) return;
    let active = true;
    loadText(skillId, wanted, version)
      .then((text) => {
        if (active) setTexts((before) => ({ ...before, [wanted]: text }));
      })
      .catch((e: unknown) => {
        if (active) failed(e, "This file could not be loaded.");
      });
    return () => {
      active = false;
    };
  }, [skillId, wanted, version]);

  // While the page is in view, notice a version published elsewhere: by the person's AI, or by
  // someone else who works on the skill. It is shown at once unless something is being typed.
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible" || now.current.busy) return;
      if (now.current.version === null) return;
      try {
        const next = await loadSkill(skillId);
        if (next.version === now.current.version) return;
        if (now.current.typing) return setNewer(next.version);
        show(next);
        // Someone published: membership moved on with it.
        const membership = await loadView().catch(() => null);
        if (membership && !("needsEnrollment" in membership)) setView(membership);
        setNotice(`Version ${next.version} was published. This page now shows it.`);
      } catch {
        // A check that fails says nothing: the next one tries again.
      }
    };
    const timer = setInterval(() => void check(), CHECK_MS);
    return () => clearInterval(timer);
  }, [skillId, show]);

  // Leaving with something typed and not saved asks first.
  const typing = draft !== null || picked !== null || writing !== null;
  useEffect(() => {
    if (!typing) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [typing]);

  /**
   * Shows the skill as it is now, with the membership it goes with. Every change to a skill moves
   * membership on, and the next change (Make it live, say) must start from where it now stands.
   */
  const refresh = async () => {
    show(await loadSkill(skillId));
    const next = await loadView().catch(() => null);
    if (next && !("needsEnrollment" in next)) setView(next);
  };

  const popup = useAppPopup({
    view,
    onView: (next) => {
      // A skill deleted from its settings has no page left to show.
      if (!next.apps.some((item) => item.id === skillId)) return window.location.assign("/");
      setView(next);
      // A version chosen in History is what this page shows next.
      if (!now.current.typing) void refresh().catch(() => {});
    },
    reload: () =>
      void loadView()
        .then((next) => {
          if (!("needsEnrollment" in next)) setView(next);
        })
        .catch(() => {}),
    here: true,
  });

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

  const adding =
    picked && page
      ? planAdd(
          picked.map((file) => ({ name: file.name, size: file.size })),
          page.files,
          folders,
        )
      : null;

  /** Runs a save; if the skill moved on meanwhile, offers its newer version. */
  const changed = async <T,>(save: () => Promise<T>): Promise<T> => {
    try {
      return await save();
    } catch (e) {
      if (page && e instanceof SkillRequestError && e.status === 409) {
        const latest = await loadSkill(skillId).catch(() => null);
        if (latest && latest.version !== page.version) setNewer(latest.version);
      }
      throw e;
    }
  };

  const actions: Actions = {
    onSelect: (path) => {
      if (draft !== null && !window.confirm("Leave this file without saving what you typed?"))
        return;
      setDraft(null);
      setSelected(path);
    },
    onEdit: () => setDraft(texts[selected] ?? ""),
    onType: setDraft,
    onCancel: () => setDraft(null),
    onSave: () =>
      void working(async () => {
        if (!page || draft === null) return;
        try {
          const saved = await saveSkillEdit(skillId, page.version, [
            { path: selected, text: draft },
          ]);
          setDraft(null);
          await refresh();
          setNotice(
            `Saved as version ${saved.version}, a preview only this skill's owners and editors see. Choose Make it live when it is ready.`,
          );
        } catch (e) {
          // The skill moved on while this person was typing: offer its new version.
          if (e instanceof SkillRequestError && e.status === 409) {
            const latest = await loadSkill(skillId).catch(() => null);
            if (latest && latest.version !== page.version) setNewer(latest.version);
          }
          throw e;
        }
      }, "Your changes could not be saved."),
    onLive: () =>
      void working(async () => {
        if (!view || !page || page.previewVersion === null) return;
        setView(
          await saveCommand(view.revision, {
            type: "memberapp.live",
            id: skillId,
            version: page.previewVersion,
          }),
        );
        await refresh();
        setNotice(
          page.canManage
            ? "It is live. Choose Share when you are ready for other people to open it."
            : "It is live.",
        );
      }, "Unable to save changes."),
    onAdd: (add) =>
      void working(async () => {
        if (!view) return;
        setView(await saveCommand(view.revision, { type: "skill.add", id: skillId, add }));
        await refresh();
        setNotice(
          add
            ? "Added. Your AI can read this skill now. Name it when you ask for the work."
            : "Removed. Your AI can no longer read this skill.",
        );
      }, "Unable to save changes."),
    onPick: (files) => {
      setDraft(null);
      setWriting(null);
      setFolders({});
      setPicked(files);
    },
    onWrite: (what) => {
      if (!page) return;
      if (draft !== null && !window.confirm("Leave this file without saving what you typed?"))
        return;
      setDraft(null);
      setPicked(null);
      setWriting(
        what === "instructions"
          ? { name: INSTRUCTIONS_PATH, text: starterSkill(page.name, page.description) }
          : { name: "", text: "" },
      );
    },
    onWriting: (next) => setWriting((before) => (before ? { ...before, ...next } : before)),
    onCancelWriting: () => setWriting(null),
    onSaveWriting: () =>
      void working(async () => {
        if (!page || !writing) return;
        const file = new File([writing.text], writing.name.trim(), { type: "text/plain" });
        const [planned] = planAdd(
          [{ name: file.name, size: file.size }],
          page.files,
          writing.folder ? { 0: writing.folder } : {},
        );
        if (!planned?.path || planned.problem) return;
        const path = planned.path;
        const saved = await changed(() => changeFiles(skillId, page.version, [{ path, file }]));
        setWriting(null);
        await refresh();
        setSelected(path);
        setNotice(
          `Saved as version ${saved.version}, a preview only this skill's owners and editors see. Choose Make it live when it is ready.`,
        );
      }, "The file could not be saved."),
    onFolder: (index, folder) => setFolders((before) => ({ ...before, [index]: folder })),
    onCancelAdd: () => setPicked(null),
    onAddFiles: () =>
      void working(async () => {
        if (!page || !picked || !adding) return;
        const add = adding.flatMap((item, index) =>
          item.problem || !item.path ? [] : [{ path: item.path, file: picked[index] }],
        );
        if (!add.length) return;
        const saved = await changed(() => changeFiles(skillId, page.version, add));
        setPicked(null);
        await refresh();
        setNotice(
          `Added as version ${saved.version}, a preview only this skill's owners and editors see. Choose Make it live when it is ready.`,
        );
      }, "The files could not be added."),
    onRemove: (path) => {
      if (
        !page ||
        !window.confirm(
          `Remove ${path} from this skill? It is saved as a preview; what is live stays until you make it live.`,
        )
      )
        return;
      void working(async () => {
        const saved = await changed(() => changeFiles(skillId, page.version, [], [path]));
        setSelected(INSTRUCTIONS_PATH);
        await refresh();
        setNotice(
          `Removed. Saved as version ${saved.version}, a preview only this skill's owners and editors see.`,
        );
      }, "The file could not be removed.");
    },
    onPopup: (kind) => popup.open(kind, skillId),
    onShowNewer: () =>
      void working(async () => {
        setDraft(null);
        setWriting(null);
        now.current.typing = false;
        await refresh();
      }, "This skill could not be loaded."),
    reload: () => void start(),
  };

  return (
    <SkillContent
      skillId={skillId}
      load={load}
      selected={selected}
      text={selected in texts ? texts[selected] : null}
      draft={draft}
      adding={adding}
      writing={writing}
      busy={busy}
      notice={notice}
      error={error}
      newer={newer}
      connected={connected}
      owners={ownersOf(view?.apps.find((app) => app.id === skillId) ?? {})}
      folder={view?.apps.find((app) => app.id === skillId)?.folder ?? null}
      popup={popup.element}
      actions={actions}
    />
  );
}
