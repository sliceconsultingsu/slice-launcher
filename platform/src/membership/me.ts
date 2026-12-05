// Who is signed in, for the parts of the side bar that need it: the person's name and picture,
// and the permissions that decide which pages they are linked to. Asked for once per page, so
// the parts that need it share one request; a page that already reads the membership view tells
// the side bar what it learned, so a change shows there at once. It only chooses what to draw;
// the server decides what each page is told.
import { useEffect, useState } from "react";

export type Me = { name: string; photo?: string; permissions: string[] };

/** What the membership API said about the person, or null when it said nothing usable. */
export function readMe(data: unknown): Me | null {
  const told = data as { me?: { name?: unknown; photo?: unknown }; permissions?: unknown } | null;
  if (!told?.me || typeof told.me !== "object") return null;
  return {
    name: typeof told.me.name === "string" ? told.me.name : "",
    photo: typeof told.me.photo === "string" ? told.me.photo : undefined,
    permissions: Array.isArray(told.permissions)
      ? told.permissions.filter((item): item is string => typeof item === "string")
      : [],
  };
}

const CHANGED = "slice-me-changed";
let asked: Promise<Me | null> | undefined;

/** The signed-in person, or null for someone signed out or when the request fails. */
export function loadMe(): Promise<Me | null> {
  asked ??= fetch("/api/membership", { cache: "no-store", redirect: "error" })
    .then(async (response) => (response.ok ? readMe(await response.json()) : null))
    .catch(() => null);
  return asked;
}

/** Tells the side bar what a page has just learned about the signed-in person. */
export function rememberMe(me: Me) {
  asked = Promise.resolve(me);
  window.dispatchEvent(new Event(CHANGED));
}

/** The signed-in person as the side bar knows them: null until known, and for someone signed out. */
export function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let active = true;
    const read = () => void loadMe().then((next) => active && setMe(next));
    read();
    window.addEventListener(CHANGED, read);
    return () => {
      active = false;
      window.removeEventListener(CHANGED, read);
    };
  }, []);
  return me;
}
