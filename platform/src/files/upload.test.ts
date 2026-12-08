import { describe, expect, it } from "vitest";
import { keepAsCopy, refusedBeforeSending, send, smallPicture } from "./upload";

const MIB = 1024 ** 2;
type Call = { method: string; path: string; body?: string | number };

/** A made-up server. `answer` decides each reply; every call is kept in order. */
function server(answer: (call: Call, seen: Call[]) => Response | Error | undefined) {
  const calls: Call[] = [];
  const fetchFn = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const body = init.body;
    const call: Call = {
      method: init.method ?? "GET",
      path: String(input),
      body: typeof body === "string" ? body : body instanceof Blob ? body.size : undefined,
    };
    calls.push(call);
    if (init.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const reply = answer(call, calls);
    if (reply instanceof Error) throw reply;
    return reply ?? Response.json({ piece: 1 });
  }) as typeof fetch;
  return { calls, fetchFn };
}
const started = (pieces: number) =>
  Response.json({ upload: "up1", pieces, pieceBytes: 8 * MIB }, { status: 201 });
const saved = { id: "f1", name: "clip.mp4", version: 1 };
const normal = (call: Call) =>
  call.method === "POST" && call.path === "/api/files/uploads"
    ? started(3)
    : call.path.endsWith("/done")
      ? Response.json({ file: saved }, { status: 201 })
      : undefined;
const blob = (bytes: number, name = "clip.mp4") =>
  Object.assign(new Blob([new Uint8Array(bytes)]), { name });

describe("sending a file", () => {
  it("starts an upload, sends its pieces in order, then finishes it", async () => {
    const { calls, fetchFn } = server(normal);
    const progress: number[] = [];
    const result = await send(blob(20 * MIB), {
      onProgress: (sent) => progress.push(sent),
      fetch: fetchFn,
    });
    expect(result).toEqual({ file: saved });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /api/files/uploads",
      "PUT /api/files/uploads/up1/1",
      "PUT /api/files/uploads/up1/2",
      "PUT /api/files/uploads/up1/3",
      "POST /api/files/uploads/up1/done",
    ]);
    expect(JSON.parse(String(calls[0].body))).toEqual({ name: "clip.mp4", bytes: 20 * MIB });
    expect(calls.slice(1, 4).map((call) => call.body)).toEqual([8 * MIB, 8 * MIB, 4 * MIB]);
    expect(progress).toEqual([8 * MIB, 16 * MIB, 20 * MIB]);
  });

  it("names the file and version a newer version replaces", async () => {
    const { calls, fetchFn } = server(normal);
    await send(blob(10), {
      replaces: { id: "f1", version: 4 },
      onProgress: () => {},
      fetch: fetchFn,
    });
    expect(JSON.parse(String(calls[0].body))).toEqual({
      name: "clip.mp4",
      bytes: 10,
      replaces: { id: "f1", version: 4 },
    });
  });

  it("sends a piece again when it fails once", async () => {
    let failed = false;
    const { calls, fetchFn } = server((call) => {
      if (call.path.endsWith("/2") && !failed) {
        failed = true;
        return new TypeError("Failed to fetch");
      }
      return normal(call);
    });
    expect(await send(blob(20 * MIB), { onProgress: () => {}, fetch: fetchFn })).toEqual({
      file: saved,
    });
    expect(calls.filter((call) => call.path.endsWith("/2"))).toHaveLength(2);
  });

  it("gives up after three tries at one piece, cancels the upload and says why", async () => {
    const { calls, fetchFn } = server((call) =>
      call.path.endsWith("/2")
        ? Response.json({ error: "Files could not be reached. Please try again." }, { status: 500 })
        : normal(call),
    );
    await expect(send(blob(20 * MIB), { onProgress: () => {}, fetch: fetchFn })).rejects.toThrow(
      "Files could not be reached. Please try again.",
    );
    expect(calls.filter((call) => call.path.endsWith("/2"))).toHaveLength(3);
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/api/files/uploads/up1" });
    expect(calls.some((call) => call.path.endsWith("/3"))).toBe(false);
  });

  it("does not try again what the server refused for a reason, and cancels", async () => {
    const { calls, fetchFn } = server((call) =>
      call.path.endsWith("/1")
        ? Response.json({ error: "There is no file here." }, { status: 404 })
        : normal(call),
    );
    await expect(send(blob(20 * MIB), { onProgress: () => {}, fetch: fetchFn })).rejects.toThrow(
      "There is no file here.",
    );
    expect(calls.filter((call) => call.path.endsWith("/1"))).toHaveLength(1);
    expect(calls.at(-1)?.method).toBe("DELETE");
  });

  it("says what the server said when it will not start the upload", async () => {
    const { calls, fetchFn } = server(() =>
      Response.json({ error: "A file can be up to 1 GB." }, { status: 413 }),
    );
    await expect(send(blob(10), { onProgress: () => {}, fetch: fetchFn })).rejects.toThrow(
      "A file can be up to 1 GB.",
    );
    expect(calls).toHaveLength(1);
  });

  it("hands back a save that was saved over, and keeps the upload", async () => {
    const { calls, fetchFn } = server((call) =>
      call.path.endsWith("/done")
        ? Response.json(
            {
              error: "Someone saved a newer version while you were working.",
              current: 5,
              upload: "up1",
            },
            { status: 409 },
          )
        : normal(call),
    );
    expect(await send(blob(10), { onProgress: () => {}, fetch: fetchFn })).toEqual({
      savedOver: { upload: "up1", current: 5 },
    });
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("cancels the upload when it is stopped", async () => {
    const stop = new AbortController();
    const { calls, fetchFn } = server((call) => {
      if (call.path.endsWith("/1")) stop.abort();
      return normal(call);
    });
    await expect(
      send(blob(20 * MIB), { onProgress: () => {}, fetch: fetchFn, signal: stop.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/api/files/uploads/up1" });
    expect(calls.some((call) => call.path.endsWith("/2"))).toBe(false);
  });

  it("gives the upload up when finishing it fails for another reason", async () => {
    const { calls, fetchFn } = server((call) =>
      call.path.endsWith("/done")
        ? Response.json({ error: "Files could not be reached. Please try again." }, { status: 500 })
        : normal(call),
    );
    await expect(send(blob(10), { onProgress: () => {}, fetch: fetchFn })).rejects.toThrow(
      "Files could not be reached. Please try again.",
    );
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/api/files/uploads/up1" });
  });

  it("keeps a saved-over upload as a copy", async () => {
    const { calls, fetchFn } = server(() => Response.json({ file: saved }, { status: 201 }));
    expect(await keepAsCopy("up1", fetchFn)).toEqual(saved);
    expect(calls).toEqual([
      { method: "POST", path: "/api/files/uploads/up1/done", body: '{"copy":true}' },
    ]);
  });

  it("says why a copy could not be kept", async () => {
    const { fetchFn } = server(() =>
      Response.json(
        { error: "That would take you over your 5 GB. Delete something first, and empty Deleted." },
        { status: 413 },
      ),
    );
    await expect(keepAsCopy("up1", fetchFn)).rejects.toThrow("That would take you over your 5 GB.");
  });
});

describe("what the page refuses before sending anything", () => {
  const GIB = 1024 ** 3;
  it("is a file over 1 GB, and one that would take the person over their allowance", () => {
    expect(refusedBeforeSending(GIB + 1, 0, 5 * GIB)).toBe("A file can be up to 1 GB.");
    expect(refusedBeforeSending(GIB, 4.5 * GIB, 5 * GIB)).toBe(
      "That would take you over your 5 GB. Delete something first, and empty Deleted.",
    );
    expect(refusedBeforeSending(GIB, 4 * GIB, 5 * GIB)).toBeNull();
    expect(refusedBeforeSending(0, 0, 5 * GIB)).toBe(
      "This file is empty. Files keeps only files with something in them.",
    );
  });
});

describe("a picture's small copy", () => {
  it("is none where the browser cannot draw the picture", async () => {
    expect(await smallPicture(new Blob([new Uint8Array([1, 2, 3])]))).toBeNull();
  });
});
