"use client";
// Where a person chooses their own picture, on My profile. The picture is cut to a square and
// made small in the browser before it is sent, so what Slice OS keeps is a few kilobytes whatever
// was chosen.
import { useRef, useState } from "react";
import { PHOTO_PIXELS, PHOTO_TYPES } from "../membership/photo";

/** The middle square of a picture, PHOTO_PIXELS wide, as a JPEG. */
async function squared(file: Blob): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const side = Math.min(picture.width, picture.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PHOTO_PIXELS;
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("No canvas");
  // A see-through picture is put on white, as a JPEG has no see-through.
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, PHOTO_PIXELS, PHOTO_PIXELS);
  pen.drawImage(
    picture,
    (picture.width - side) / 2,
    (picture.height - side) / 2,
    side,
    side,
    0,
    0,
    PHOTO_PIXELS,
    PHOTO_PIXELS,
  );
  picture.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (made) => (made ? resolve(made) : reject(new Error("No picture"))),
      "image/jpeg",
      0.9,
    ),
  );
}

export function PhotoPicker({
  hasPhoto,
  onChanged,
}: {
  hasPhoto: boolean;
  /** Called once the change is saved, to load the person's record again. */
  onChanged: () => void | Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed: boolean } | null>(null);

  async function save(body: Blob | null) {
    const response = await fetch("/api/photos", {
      method: body ? "POST" : "DELETE",
      ...(body ? { headers: { "Content-Type": body.type }, body } : {}),
    });
    if (!response.ok) {
      const told = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new Error(told?.error ?? "Your picture could not be saved. Try again.");
    }
    await onChanged();
  }
  async function run(work: () => Promise<void>, done: string) {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      setMessage({ text: done, failed: false });
    } catch (error) {
      setMessage({
        text: error instanceof Error && error.message ? error.message : "Something went wrong.",
        failed: true,
      });
    } finally {
      setBusy(false);
    }
  }
  const choose = (file: File) =>
    run(async () => {
      let small: Blob;
      try {
        small = await squared(file);
      } catch {
        throw new Error("That file could not be read as a picture. Choose a JPEG, PNG or WebP.");
      }
      await save(small);
    }, "Your picture is changed.");

  return (
    <div className="photo-picker">
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept={PHOTO_TYPES.join(",")}
        aria-label="Choose a picture"
        tabIndex={-1}
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          // The same file can be chosen again after a failure.
          event.target.value = "";
          if (file) void choose(file);
        }}
      />
      <div className="photo-picker-actions">
        <button
          className="secondary-button"
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {hasPhoto ? "Change picture" : "Add a picture"}
        </button>
        {hasPhoto && (
          <button
            className="text-button"
            type="button"
            disabled={busy}
            onClick={() => void run(() => save(null), "Your picture is removed.")}
          >
            Remove
          </button>
        )}
      </div>
      <p className="field-note">
        Shown beside your name to the people who can see your name. Slice OS starts with the picture
        on your Google account; after that it changes only here.
      </p>
      <p className="photo-picker-status" role="status" data-failed={message?.failed || undefined}>
        {busy ? "Saving your picture…" : (message?.text ?? "")}
      </p>
    </div>
  );
}
