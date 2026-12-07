"use client";
// A person's icon: their picture, or a tinted circle with their initials when they have none or
// it does not load. It is decoration beside a name that is always written out, so it is hidden
// from screen readers.
import { useState } from "react";
import { initials, tintOf } from "./owners";

export function Avatar({
  name,
  photo,
  className,
  size,
}: {
  name: string;
  /** Where the picture is answered from, as the server told it. */
  photo?: string;
  /** Which of the icon styles in globals.css this is, such as "owner-avatar". */
  className: string;
  /** How wide the icon is drawn, in CSS pixels. */
  size: number;
}) {
  // The address that failed, not a flag: a picture that changes gets a fresh try.
  const [failed, setFailed] = useState<string | null>(null);
  const shown = photo && failed !== photo ? photo : null;
  return (
    <span className={shown ? className : `${className} tint-${tintOf(name)}`} aria-hidden="true">
      {shown ? (
        <img
          src={shown}
          alt=""
          width={size}
          height={size}
          decoding="async"
          onError={() => setFailed(shown)}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}
