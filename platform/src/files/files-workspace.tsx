"use client";
// The Files page (docs/files.md): holds what the person chose and what the server answered, and
// asks /api/files again when a choice changes. src/files/files-view.tsx draws it.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Layout, Listing, Scope } from "./files-model";
import { FileMenu, RenameField, deleteQuestion, leftFor, type FileAction } from "./file-menu";
import { FilesView, SendingView, UploadButton } from "./files-view";
import { OpenWithView } from "./open-with-dialog";
import type { Offered } from "./opens";
import { PreviewView, readPreview } from "./preview";
import { FILE_LIMITS } from "./rules";
import { rows } from "./table-text";
import type { FileKind } from "./rules";
import type { FileView, Shared } from "./service";
import { ShareDialogView } from "./share-dialog";
import { StorageView, type Stored } from "./storage-view";
import { keepAsCopy, refusedBeforeSending, send, smallPicture, type Sending } from "./upload";
import { VersionsDialogView, type Version } from "./versions-dialog";

/** One upload's line; `fileId` names the file a newer version was for. */
type Line = Sending & { key: number; fileId?: string };
type Preview = {
  file: FileView;
  text: string | null;
  table: { rows: string[][]; more: boolean } | null;
  partial: boolean;
  error: string | null;
};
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
  const [renaming, setRenaming] = useState<string | null>(null);
  const [versionsOf, setVersionsOf] = useState<FileView | null>(null);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const newer = useRef<HTMLInputElement>(null);
  const [sharing, setSharing] = useState<{
    file: FileView;
    shares: Shared[] | null;
    query: string;
    error: string | null;
  } | null>(null);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  // The apps a file can be opened with, while the person is choosing one.
  const [openingWith, setOpeningWith] = useState<{
    file: FileView;
    apps: Offered[] | null;
    error: string | null;
  } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [storage, setStorage] = useState<Stored[] | null | "closed">("closed");
  // A Slice admin looking at one member's files, from Storage by person.
  const [viewing, setViewing] = useState<{ id: string; name: string } | null>(null);
  const replacing = useRef<{ id: string; version: number } | null>(null);
  // Only the newest question's answer is shown, whatever order the answers arrive in.
  const latest = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  // Files are sent one at a time, in the order they were chosen.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const lines = useRef(0);
  // One way to stop each file being sent, by its line.
  const stoppers = useRef(new Map<number, AbortController>());

  useEffect(() => {
    const kept = window.localStorage.getItem(LAYOUT_KEY);
    if (kept === "tiles" || kept === "list") setLayout(kept);
  }, []);

  const load = useCallback(
    async (after?: string) => {
      const asking = ++latest.current;
      const query = new URLSearchParams({ scope: viewing ? "yours" : scope });
      if (viewing) query.set("member", viewing.id);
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
    [scope, kind, asked, viewing],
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
            : {
                key,
                name: file.name,
                bytes: file.size,
                sent: 0,
                state: "sending",
                fileId: replaces?.id,
              },
        ]);
        if (refused) continue;
        const stopper = new AbortController();
        stoppers.current.set(key, stopper);
        queue.current = queue.current.then(async () => {
          try {
            const result = await send(file, {
              replaces,
              onProgress: (sent) => change(key, { sent }),
              signal: stopper.signal,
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
            // A file the person stopped just goes; the upload was already given up.
            if (stopper.signal.aborted) drop(key);
            else
              change(key, {
                state: "failed",
                error: error instanceof Error ? error.message : UNREACHABLE,
              });
          } finally {
            stoppers.current.delete(key);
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
      // Nothing is uploaded while an admin is looking at someone else's files.
      if (!files.length || viewing) return;
      event.preventDefault();
      upload(files);
    };
    document.addEventListener("dragover", over);
    document.addEventListener("drop", dropped);
    return () => {
      document.removeEventListener("dragover", over);
      document.removeEventListener("drop", dropped);
    };
  }, [upload, viewing]);

  /** Asks for one change to a file; true when it was made. A refusal is shown in its words. */
  const patch = async (id: string, change: Record<string, unknown>) => {
    setBusy(true);
    try {
      const answer = await fetch(`/api/files/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      if (!answer.ok) {
        setError(await refusal(answer));
        return false;
      }
      await load();
      return true;
    } catch {
      setError(UNREACHABLE);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const showVersions = async (file: FileView) => {
    setVersionsOf(file);
    setVersions(null);
    const answer = await fetch(`/api/files/${encodeURIComponent(file.id)}`, {
      cache: "no-store",
    }).catch(() => null);
    if (!answer?.ok) {
      setVersionsOf(null);
      setError(answer ? await refusal(answer) : UNREACHABLE);
      return;
    }
    const told = (await answer.json()) as { file: FileView & { versions: Version[] } };
    setVersionsOf(told.file);
    setVersions(told.file.versions);
  };

  const showSharing = async (file: FileView) => {
    setSharing({ file, shares: null, query: "", error: null });
    const [about, membership] = await Promise.all([
      fetch(`/api/files/${encodeURIComponent(file.id)}`, { cache: "no-store" }).catch(() => null),
      people.length ? null : fetch("/api/membership", { cache: "no-store" }).catch(() => null),
    ]);
    if (membership?.ok) {
      // Only active members can be given a file. Someone without the member directory is told
      // nobody, and the box finds no one.
      const told = (await membership.json()) as {
        members?: { id: string; name: string; status?: string }[];
      };
      setPeople(
        (told.members ?? [])
          .filter((member) => member.status === undefined || member.status === "active")
          .map((member) => ({ id: member.id, name: member.name || "Member" })),
      );
    }
    if (!about?.ok) {
      setSharing(null);
      setError(about ? await refusal(about) : UNREACHABLE);
      return;
    }
    const told = (await about.json()) as { file: FileView & { shares?: Shared[] } };
    setSharing((open) => open && { ...open, shares: told.file.shares ?? [] });
  };

  const share = async (member: string, role: "viewer" | "editor" | null) => {
    if (!sharing) return;
    setBusy(true);
    try {
      const answer = await fetch(`/api/files/${encodeURIComponent(sharing.file.id)}/shares`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ member, role }),
      });
      if (!answer.ok) {
        const error = await refusal(answer);
        setSharing((open) => open && { ...open, error });
        return;
      }
      const { shares } = (await answer.json()) as { shares: Shared[] };
      setSharing((open) => open && { ...open, shares, error: null });
    } catch {
      setSharing((open) => open && { ...open, error: UNREACHABLE });
    } finally {
      setBusy(false);
    }
  };

  /** Asks which apps can open a file, and which of them hold it already. */
  const showOpenWith = async (file: FileView) => {
    setOpeningWith((open) =>
      open?.file.id === file.id ? open : { file, apps: null, error: null },
    );
    const answer = await fetch(`/api/files/${encodeURIComponent(file.id)}/apps`, {
      cache: "no-store",
    }).catch(() => null);
    if (!answer?.ok) {
      setOpeningWith(null);
      setError(answer ? await refusal(answer) : UNREACHABLE);
      return;
    }
    const { apps } = (await answer.json()) as { apps: Offered[] };
    setOpeningWith((open) => (open && open.file.id === file.id ? { ...open, apps } : open));
  };

  /**
   * Hands the file to an app and goes to it, or takes it back and asks for the list again. A
   * refusal is said in the pop-up, in the server's words.
   */
  const handOver = async (app: string, give: boolean) => {
    if (!openingWith) return;
    const { file } = openingWith;
    setBusy(true);
    try {
      const answer = await fetch(
        `/api/files/${encodeURIComponent(file.id)}/apps/${encodeURIComponent(app)}`,
        { method: give ? "PUT" : "DELETE" },
      );
      if (!answer.ok) {
        const error = await refusal(answer);
        setOpeningWith((open) => open && { ...open, error });
        return;
      }
      if (!give) {
        setOpeningWith((open) => open && { ...open, error: null });
        // The pop-up's list again, and the page's: a file no app has any more may lose the item.
        await showOpenWith(file);
        void load();
        return;
      }
      // The app's page on Slice OS, which shows the app with this file in it.
      const { open } = (await answer.json()) as { open?: unknown };
      if (typeof open === "string" && open.startsWith("/build/")) window.location.assign(open);
      else setOpeningWith((shown) => shown && { ...shown, error: UNREACHABLE });
    } catch {
      setOpeningWith((open) => open && { ...open, error: UNREACHABLE });
    } finally {
      setBusy(false);
    }
  };

  const showStorage = async () => {
    if (storage !== "closed") {
      setStorage("closed");
      return;
    }
    setStorage(null);
    const answer = await fetch("/api/files/storage", { cache: "no-store" }).catch(() => null);
    if (!answer?.ok) {
      setStorage("closed");
      setError(answer ? await refusal(answer) : UNREACHABLE);
      return;
    }
    setStorage(((await answer.json()) as { people: Stored[] }).people);
  };

  const open = async (file: FileView) => {
    setPreview({ file, text: null, table: null, partial: false, error: null });
    if (file.draw !== "text" && file.draw !== "table") return;
    try {
      const { text, partial } = await readPreview(file);
      const separator = file.name.toLowerCase().endsWith(".tsv") ? "\t" : ",";
      setPreview((shown) =>
        shown?.file.id === file.id
          ? file.draw === "table"
            ? // The first row is the headings, then up to 200 rows under them.
              { ...shown, partial, table: rows(text, separator, FILE_LIMITS.previewRows + 1) }
            : { ...shown, partial, text }
          : shown,
      );
    } catch (error) {
      setPreview((shown) =>
        shown?.file.id === file.id
          ? { ...shown, error: error instanceof Error ? error.message : UNREACHABLE }
          : shown,
      );
    }
  };

  const act = (action: FileAction, file: FileView) => {
    setError(null);
    if (action === "open") void open(file);
    else if (action === "open-with") void showOpenWith(file);
    else if (action === "rename") setRenaming(file.id);
    else if (action === "versions") void showVersions(file);
    else if (action === "share") void showSharing(file);
    else if (action === "new-version") {
      replacing.current = { id: file.id, version: file.version };
      newer.current?.click();
    } else if (action === "delete") {
      if (window.confirm(deleteQuestion(file.name))) void patch(file.id, { deleted: true });
    } else if (action === "restore") void patch(file.id, { deleted: false });
  };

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
      <input
        ref={newer}
        type="file"
        hidden
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          if (file && replacing.current) upload([file], replacing.current);
          replacing.current = null;
          event.target.value = "";
        }}
      />
      {versionsOf && (
        <VersionsDialogView
          file={versionsOf}
          versions={versions}
          busy={busy}
          now={now}
          onClose={() => setVersionsOf(null)}
          onBringBack={(version) =>
            void patch(versionsOf.id, { version }).then(
              (done) => done && void showVersions(versionsOf),
            )
          }
        />
      )}
      {openingWith && (
        <OpenWithView
          file={openingWith.file}
          apps={openingWith.apps}
          busy={busy}
          error={openingWith.error}
          onOpen={(app) => void handOver(app, true)}
          onTake={(app) => void handOver(app, false)}
          onClose={() => setOpeningWith(null)}
        />
      )}
      {preview && (
        <PreviewView
          file={preview.file}
          text={preview.text}
          table={preview.table}
          partial={preview.partial}
          error={preview.error}
          onClose={() => setPreview(null)}
        />
      )}
      {sharing &&
        (sharing.shares ? (
          <ShareDialogView
            file={sharing.file}
            shares={sharing.shares}
            people={people}
            query={sharing.query}
            busy={busy}
            error={sharing.error}
            onQuery={(query) => setSharing((open) => open && { ...open, query })}
            onShare={(member, role) => void share(member, role)}
            onClose={() => setSharing(null)}
          />
        ) : (
          <p role="status">Loading who this file is shared with…</p>
        ))}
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
        viewing={
          viewing
            ? {
                name: viewing.name,
                onBack: () => {
                  setViewing(null);
                  setKind("all");
                  setListing(null);
                },
              }
            : undefined
        }
        actions={<UploadButton onPick={() => picker.current?.click()} />}
        menu={(file) => (
          <FileMenu
            file={file}
            openWith={viewing ? [] : listing?.openWith}
            held={!viewing && (listing?.held ?? []).includes(file.id)}
            onAction={act}
          />
        )}
        foot={
          listing?.admin && (
            <div className="files-admin">
              <button
                type="button"
                className="secondary-button"
                aria-expanded={storage !== "closed"}
                onClick={() => void showStorage()}
              >
                Storage by person
              </button>
              {storage === null && <p role="status">Loading storage…</p>}
              {Array.isArray(storage) && (
                <StorageView
                  people={storage}
                  onPerson={(person) => {
                    setViewing({ id: person.id, name: person.name });
                    setKind("all");
                    setSearch("");
                    setAsked("");
                    setListing(null);
                    window.scrollTo({ top: 0 });
                  }}
                />
              )}
            </div>
          )
        }
        note={(file) =>
          file.deletedAt ? <p className="files-tile-meta">{leftFor(file.deletedAt, now)}</p> : null
        }
        rename={(file) =>
          renaming === file.id ? (
            <RenameField
              name={file.name}
              busy={busy}
              onCancel={() => setRenaming(null)}
              onSave={(name) =>
                void patch(file.id, { name }).then((done) => done && setRenaming(null))
              }
            />
          ) : null
        }
        sending={
          <SendingView
            sending={sending}
            onDismiss={(item) => drop(keyOf(item))}
            onStop={(item) => stoppers.current.get(keyOf(item))?.abort()}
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
              const id = (item as Line).fileId;
              if (id)
                void fetch(`/api/files/${encodeURIComponent(id)}`, { cache: "no-store" })
                  .then(async (answer) => {
                    if (!answer.ok) return;
                    const { file } = (await answer.json()) as { file: FileView };
                    if (file.draw) void open(file);
                  })
                  .catch(() => undefined);
            }}
          />
        }
      />
    </>
  );
}
