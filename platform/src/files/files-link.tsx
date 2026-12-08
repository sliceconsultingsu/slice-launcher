"use client";
// The side bar's link to Files (docs/files.md), under Applications. It is drawn only once the
// side bar knows Files is switched on, so while it is off nobody sees it.
import { useMe } from "../membership/me";

export function FilesLinkView({ shown, current }: { shown: boolean; current: boolean }) {
  if (!shown) return null;
  return (
    <a className="site-nav-link" href="/files" aria-current={current ? "page" : undefined}>
      <svg
        className="site-nav-icon"
        viewBox="0 0 24 24"
        width="17"
        height="17"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />
      </svg>
      Files
    </a>
  );
}

export function FilesLink({ current }: { current: boolean }) {
  const me = useMe();
  return <FilesLinkView shown={me?.files === true} current={current} />;
}
