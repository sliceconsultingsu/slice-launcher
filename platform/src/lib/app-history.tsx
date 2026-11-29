"use client";
// An app's History, opened from the bar of its own view (docs/member-apps.md): every version
// listed, with the way to look at one and to bring it back. For the app's owners and editors.
import type { AppView, Command } from "../membership/contracts";
import type { MemberAppInfo } from "./member-about-view";
import { historyRows } from "./member-app-model";

export function AppHistory({
  told,
  info,
  save,
  busy,
}: {
  told: AppView;
  info: MemberAppInfo;
  save: (command: Command) => void;
  busy: boolean;
}) {
  const manage = told.member?.manage;
  if (!manage) return <p>Only this app&apos;s owners and editors can see its versions.</p>;
  const rows = historyRows(told, info.versions ?? []);
  if (manage.latest === 0 || rows.length === 0)
    return <p>Nothing has been published yet, so there are no versions to show.</p>;
  const preview = (version: number | null) =>
    save({ type: "memberapp.preview", id: told.id, version });
  return (
    <div className="app-history">
      <p>
        Every version is kept. <strong>View</strong> one to see it running here. Only this
        app&apos;s owners and editors see it; everyone else keeps what is live. To bring it back for
        everyone, view it, then choose <strong>Make it live</strong>.
      </p>
      <ul className="manage-list">
        {rows.map((row) => (
          <li key={row.version}>
            <span className="manage-name">
              Version {row.version}
              <span className="field-note app-history-line">{row.line}</span>
            </span>
            {row.live && <span className="status-badge status-active">Live</span>}
            {row.viewed && <span className="status-badge status-pending">Viewing</span>}
            {row.can.view && (
              <button
                className="secondary-button"
                type="button"
                disabled={busy}
                onClick={() => preview(row.version)}
              >
                View<span className="sr-only"> version {row.version}</span>
              </button>
            )}
            {row.can.live && (
              <button
                className="primary-button"
                type="button"
                disabled={busy}
                onClick={() => save({ type: "memberapp.live", id: told.id, version: row.version })}
              >
                Make it live<span className="sr-only">: version {row.version}</span>
              </button>
            )}
            {row.can.stop && (
              <button
                className="secondary-button"
                type="button"
                disabled={busy}
                onClick={() => preview(null)}
              >
                Stop viewing<span className="sr-only"> version {row.version}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {rows.some((row) => row.viewed && !row.can.live && !row.live) && (
        <p className="field-note">Nothing is live, so an owner is the one who makes it live.</p>
      )}
      {manage.latest > rows.length && (
        <p className="field-note">
          These are the latest {rows.length} of {manage.latest} versions.
        </p>
      )}
    </div>
  );
}
