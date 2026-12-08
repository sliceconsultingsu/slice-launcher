"use client";
// The Files page (docs/files.md): holds what the person chose and what the server answered, and
// asks /api/files again when a choice changes. src/files/files-view.tsx draws it.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Layout, Listing, Scope } from "./files-model";
import { FilesView } from "./files-view";
import type { FileKind } from "./rules";

const LAYOUT_KEY = "slice-files-layout";
/** How long the search box waits after the last key before asking. */
const SEARCH_WAIT = 250;
const UNREACHABLE = "Files could not be reached. Please try again.";

/** The server's sentence from a refused answer, or a plain one when it gave none. */
export async function refusal(response: Response): Promise<string> {
  const told = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof told?.error === "string" ? told.error : UNREACHABLE;
}

export function FilesWorkspace() {
  const [scope, setScope] = useState<Scope>("yours");
  const [kind, setKind] = useState<FileKind | "all">("all");
  const [search, setSearch] = useState("");
  const [asked, setAsked] = useState("");
  const [layout, setLayout] = useState<Layout>("tiles");
  const [listing, setListing] = useState<Listing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  // Only the newest question's answer is shown, whatever order the answers arrive in.
  const latest = useRef(0);

  useEffect(() => {
    const kept = window.localStorage.getItem(LAYOUT_KEY);
    if (kept === "tiles" || kept === "list") setLayout(kept);
  }, []);

  const load = useCallback(
    async (after?: string) => {
      const asking = ++latest.current;
      const query = new URLSearchParams({ scope });
      if (kind !== "all") query.set("kind", kind);
      if (asked.trim()) query.set("search", asked.trim());
      if (after) query.set("after", after);
      setBusy(true);
      try {
        const response = await fetch(`/api/files?${query}`, { cache: "no-store" });
        if (asking !== latest.current) return;
        if (!response.ok) {
          setError(await refusal(response));
          return;
        }
        const next = (await response.json()) as Listing;
        setListing((before) =>
          after && before ? { ...next, files: [...before.files, ...next.files] } : next,
        );
        setError(null);
        setNow(new Date());
      } catch {
        if (asking === latest.current) setError(UNREACHABLE);
      } finally {
        if (asking === latest.current) setBusy(false);
      }
    },
    [scope, kind, asked],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const waiting = window.setTimeout(() => setAsked(search), SEARCH_WAIT);
    return () => window.clearTimeout(waiting);
  }, [search]);

  return (
    <FilesView
      listing={listing}
      scope={scope}
      kind={kind}
      search={search}
      layout={layout}
      busy={busy}
      error={error}
      now={now}
      onScope={(next) => {
        setScope(next);
        setKind("all");
      }}
      onKind={setKind}
      onSearch={setSearch}
      onLayout={(next) => {
        setLayout(next);
        window.localStorage.setItem(LAYOUT_KEY, next);
      }}
      onMore={() => listing?.next && void load(listing.next)}
    />
  );
}
