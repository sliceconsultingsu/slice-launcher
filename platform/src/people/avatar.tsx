"use client";
// A person's icon: the picture on their Google account, or the first letter of their name when
// they have none or it does not load. It is decoration beside a name that is always written out,
// so it is hidden from screen readers.
import { useState } from "react";
import { photoAt } from "../membership/photo";
import { initial } from "./owners";

export function Avatar({
  name,
  photo,
  className,
  size,
}: {
  name: string;
  /** The picture's address, as the server told it. */
  photo?: string;
  /** Which of the icon styles in globals.css this is, such as "owner-avatar". */
  className: string;
  /** How wide the icon is drawn, in CSS pixels. The picture is asked for at twice that. */
  size: number;
}) {
  // The address that failed, not a flag: a picture that changes gets a fresh try.
  const [failed, setFailed] = useState<string | null>(null);
  const shown = photo && failed !== photo ? photo : null;
  return (
    <span className={className} aria-hidden="true">
      {shown ? (
        <img
          src={photoAt(shown, size * 2)}
          alt=""
          width={size}
          height={size}
          decoding="async"
          // Google is not told which page showed the picture.
          referrerPolicy="no-referrer"
          onError={() => setFailed(shown)}
        />
      ) : (
        initial(name)
      )}
    </span>
  );
}
