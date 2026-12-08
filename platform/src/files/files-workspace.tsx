"use client";
// The Files page (docs/files.md): holds what the person chose and what the server answered, and
// asks /api/files again when a choice changes. src/files/files-view.tsx draws it.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Layout, Listing, Scope } from "./files-model";
import { FilesView, SendingView, UploadButton } from "./files-view";
import type { FileKind } from "./rules";
import type { FileView } from "./service";
import { keepAsCopy, refusedBeforeSending, send, smallPicture, type Sending } from "./upload";

type Line = Sending & { key: number };
/** How long a line for a saved file stays before it goes. */
const SAVED_SHOWN = 4000;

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
  const [sending, setSending] = useState<Line[]>([]);
  // Only the newest question's answer is shown, whatever order the answers arrive in.
  const latest = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  // Files are sent one at a time, in the order they were chosen.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const lines = useRef(0);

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

  const change = (key: number, next: Partial<Sending>) =>
    setSending((all) => all.map((line) => (line.key === key ? { ...line, ...next } : line)));
  const drop = (key: number) => setSending((all) => all.filter((line) => line.key !== key));
  const saved = (key: number, file: FileView) => {
    change(key, { state: "done", file });
    window.setTimeout(() => drop(key), SAVED_SHOWN);
    void load();
  };

  /** Sends files, one after another. With `replaces`, the one file is a newer version. */
  const upload = useCallback(
    (chosen: File[], replaces?: { id: string; version: number }) => {
      // What is already queued counts, so a second batch is not let past the allowance.
      let held = sending
        .filter((line) => line.state === "sending")
        .reduce((sum, line) => sum + line.bytes, 0);
      for (const file of chosen) {
        const key = ++lines.current;
        const refused = replaces
          ? refusedBeforeSending(file.size, 0, Number.POSITIVE_INFINITY)
          : refusedBeforeSending(
              file.size,
              (listing?.used ?? 0) + held,
              listing?.allowance ?? Number.POSITIVE_INFINITY,
            );
        if (!refused && !replaces) held += file.size;
        setSending((all) => [
          ...all,
          refused
            ? { key, name: file.name, bytes: file.size, sent: 0, state: "failed", error: refused }
            : { key, name: file.name, bytes: file.size, sent: 0, state: "sending" },
        ]);
        if (refused) continue;
        queue.current = queue.current.then(async () => {
          try {
            const result = await send(file, {
              replaces,
              onProgress: (sent) => change(key, { sent }),
            });
            if ("savedOver" in result) {
              change(key, { state: "saved-over", upload: result.savedOver.upload });
              return;
            }
            saved(key, result.file);
            if (result.file.kind === "picture") {
              // A small copy for the tile. Without one the tile shows an icon, so a failure is let go.
              const small = await smallPicture(file);
              if (small) {
                const kept = await fetch(`/api/files/${result.file.id}/thumb`, {
                  method: "PUT",
                  body: small,
                }).catch(() => null);
                if (kept?.ok) void load();
              }
            }
          } catch (error) {
            change(key, {
              state: "failed",
              error: error instanceof Error ? error.message : UNREACHABLE,
            });
          }
        });
      }
    },
    [sending, listing, load],
  );

  useEffect(() => {
    // Files dropped anywhere on the page are uploaded.
    const over = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    const dropped = (event: DragEvent) => {
      const files = [...(event.dataTransfer?.files ?? [])];
      if (!files.length) return;
      event.preventDefault();
      upload(files);
    };
    document.addEventListener("dragover", over);
    document.addEventListener("drop", dropped);
    return () => {
      document.removeEventListener("dragover", over);
      document.removeEventListener("drop", dropped);
    };
  }, [upload]);

  const keyOf = (item: Sending) => (item as Line).key;
  return (
    <>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          upload([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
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
        actions={<UploadButton onPick={() => picker.current?.click()} />}
        sending={
          <SendingView
            sending={sending}
            onDismiss={(item) => drop(keyOf(item))}
            onCopy={(item) => {
              if (!item.upload) return;
              change(keyOf(item), { state: "sending", sent: item.bytes });
              keepAsCopy(item.upload)
                .then((file) => saved(keyOf(item), file))
                .catch((error: unknown) =>
                  change(keyOf(item), {
                    state: "failed",
                    error: error instanceof Error ? error.message : UNREACHABLE,
                  }),
                );
            }}
            onNewer={(item) => {
              // Their upload is given up, so it no longer holds room in anyone's allowance.
              if (item.upload)
                void fetch(`/api/files/uploads/${encodeURIComponent(item.upload)}`, {
                  method: "DELETE",
                }).catch(() => undefined);
              drop(keyOf(item));
              void load();
            }}
          />
        }
      />
    </>
  );
}
