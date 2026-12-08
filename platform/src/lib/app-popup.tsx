"use client";
// An app's pop-ups: Details for everyone who can see the app and Settings for its owners, both
// behind its card's three dots, and History and Manage for its owners and editors, from its own
// view. What is shown follows the membership view; the server enforces access on its own.
import { PrivateHint } from "@slice/ui";
import Markdown, { type Components } from "react-markdown";
import { messageFor } from "../build/model";
import { CopyField } from "../connect-ai/copy-field";
import type { AppView, Command, View } from "../membership/contracts";
import { skillFolder } from "../membership/skill-folders";
import { ManageBody } from "./about-view";
import { yourAccess } from "./app-manage-model";
import { AppDialog } from "./app-dialog";
import { AppHistory } from "./app-history";
import { AppManage } from "./app-manage-panel";
import type { AppPopupKind } from "./app-grid-view";
import type { VisibleApp } from "./app-sections";
import { getAppUrl } from "./apps";
import { MemberAppPanel, type MemberAppInfo } from "./member-about-view";
import { publicRule } from "./member-app-model";
import { OwnedBy } from "../people/owner-chips";
import { ownersOf } from "../people/owners";

/** What is known about a member app beyond the membership view: its guide and versions. */
export type MemberInfoLoad = { kind: "loading" } | { kind: "loaded"; info: MemberAppInfo | null };

// The pop-up's own title is the heading above the guide, so the guide's headings start lower.
const guideHeadings: Components = { h1: "h3", h2: "h3", h3: "h4", h4: "h5" };

/** A guide opens with the app's name as its title; the pop-up already has that as its own. */
export const withoutTitle = (markdown: string) => markdown.replace(/^\s*# [^\n]*\n*/, "");

function Guide({
  told,
  guide,
  member,
}: {
  told: AppView;
  guide: string | null;
  member: MemberInfoLoad | null;
}) {
  const skill = told.member?.kind === "skill";
  if (told.member && !told.member.live && !told.canEdit)
    return <p>This {skill ? "skill" : "app"} is offline. Ask its owners when it will be back.</p>;
  if (member?.kind === "loading") return <p role="status">Loading the guide…</p>;
  const markdown = member ? (member.info?.guide ?? null) : guide;
  if (markdown === null || (skill && !markdown.trim()))
    return <p>{skill ? "This skill has no instructions yet." : "This app has no guide yet."}</p>;
  return (
    // Raw HTML is never rendered; react-markdown also strips unsafe link protocols.
    <Markdown skipHtml components={guideHeadings}>
      {withoutTitle(markdown)}
    </Markdown>
  );
}

function Details({
  tile,
  told,
  view,
  guide,
  member,
  address,
  here,
}: {
  tile: VisibleApp;
  told: AppView;
  view: View;
  guide: string | null;
  member: MemberInfoLoad | null;
  address: string | null;
  here: boolean;
}) {
  const { app } = tile;
  const owners = ownersOf(told);
  // On the app's own workspace there is nowhere to send the person: they are already in it.
  const href = here ? null : tile.href === undefined ? getAppUrl(app) : tile.href;
  return (
    <>
      <p className="app-dialog-lead">{app.description}</p>
      <p className="about-summary">
        {told.visibility === "public" ? "Public" : <PrivateHint className="private-hint-text" />}
        {" · "}
        {owners.length ? <OwnedBy owners={owners} /> : "Managed by Slice's admins"}
        {" · "}
        {yourAccess(told)}
        {skillFolder(told.folder) && ` · In ${skillFolder(told.folder)?.name}`}
      </p>
      {address && (
        <p className="field-note">
          Its address: <a href={address}>{address.replace("https://", "")}</a>
        </p>
      )}
      <article className="guide-content">
        <Guide told={told} guide={guide} member={member} />
      </article>
      <section className="app-dialog-section" aria-labelledby="app-dialog-ai">
        <h3 id="app-dialog-ai">For your AI</h3>
        <p>
          {told.member?.kind === "skill"
            ? told.canEdit
              ? told.member.manage?.latest === 0
                ? "Paste this into your AI. It builds the skill with you."
                : "Your AI can read this skill and publish changes to it. Give it this message and finish the last line."
              : told.member.added
                ? "Your AI can read this skill. Give it this message and finish the last line."
                : "Add this skill to your AI on its page first. Then give your AI this message and finish the last line."
            : told.member && told.canEdit
              ? told.member.manage?.latest === 0
                ? "Paste this into your AI. It builds the app with you."
                : "Your AI can read this app's files and publish changes to it, with the access you have. Give it this message and finish the last line."
              : "Your AI works with the access you have and no more. Give it this message and finish the last line."}
        </p>
        <CopyField
          id="app-dialog-message"
          label="Message for your AI"
          value={messageFor(view, told, app)}
          buttonLabel="Copy the message"
          multiline
          rows={5}
        />
        <p className="field-note">
          Not connected yet? <a href="/connect-ai">Connect your AI</a>.
        </p>
      </section>
      {href && (
        <p className="app-dialog-actions">
          <a className="primary-button" href={href}>
            Open<span className="sr-only"> {app.name}</span>
          </a>
        </p>
      )}
    </>
  );
}

export function AppPopup({
  kind,
  tile,
  told,
  view,
  guide,
  member,
  address,
  save,
  reload,
  busy = false,
  notice = "",
  error = "",
  here = false,
  onKind,
  onClose,
}: {
  kind: AppPopupKind;
  tile: VisibleApp;
  told: AppView;
  view: View;
  /** A built-in app's guide, as Markdown. */
  guide: string | null;
  /** A member app's guide and versions; null for a built-in app. */
  member: MemberInfoLoad | null;
  /** A member app's own address. */
  address: string | null;
  save: (command: Command) => void;
  reload: () => void;
  busy?: boolean;
  notice?: string;
  error?: string;
  /** Whether the page showing this is the app's own workspace, so Details offers no way in. */
  here?: boolean;
  /** Shows another of the app's pop-ups in this one's place. */
  onKind?: (kind: AppPopupKind) => void;
  onClose: () => void;
}) {
  const { app } = tile;
  if (kind === "manage")
    return (
      <AppDialog title={`Manage ${app.name}`} onClose={onClose}>
        {member?.kind === "loading" && <p role="status">Loading…</p>}
        {member?.kind === "loaded" &&
          (member.info?.sharing ? (
            <AppManage
              told={told}
              info={member.info}
              onShare={told.settings && onKind ? () => onKind("settings") : undefined}
              onHistory={
                member.info.versions?.length && onKind ? () => onKind("history") : undefined
              }
            />
          ) : (
            <p>Only this app&apos;s owners and editors can manage it.</p>
          ))}
        {!member && <p>This app is managed by Slice&apos;s admins.</p>}
      </AppDialog>
    );
  if (kind === "details")
    return (
      <AppDialog title={app.name} onClose={onClose}>
        <Details
          tile={tile}
          told={told}
          view={view}
          guide={guide}
          member={member}
          address={address}
          here={here}
        />
      </AppDialog>
    );
  if (kind === "history")
    return (
      <AppDialog title={`History of ${app.name}`} onClose={onClose}>
        {error && (
          <div className="notice error-notice" role="alert">
            <p>{error}</p>
            <button className="secondary-button" type="button" onClick={reload}>
              Reload
            </button>
          </div>
        )}
        {member?.kind === "loading" && <p role="status">Loading versions…</p>}
        {member?.kind === "loaded" &&
          (member.info ? (
            <AppHistory told={told} info={member.info} save={save} busy={busy} />
          ) : (
            <p>This app&apos;s versions could not be loaded.</p>
          ))}
      </AppDialog>
    );
  return (
    <AppDialog title={`Settings for ${app.name}`} onClose={onClose}>
      {told.settings ? (
        <ManageBody
          app={app}
          view={view}
          settings={told.settings}
          save={save}
          reload={reload}
          busy={busy}
          notice={notice}
          error={error}
          {...(told.member
            ? {
                publicRule: publicRule(told, view.me.owner),
                publicRequestedBy: told.member.manage?.publicRequestedBy ?? null,
              }
            : {})}
        >
          {told.member && <MemberAppPanel told={told} address={address} save={save} busy={busy} />}
        </ManageBody>
      ) : (
        <p>Only an owner of this app can change its settings.</p>
      )}
    </AppDialog>
  );
}
