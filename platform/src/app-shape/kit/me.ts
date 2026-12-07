// Who is using the app, as Slice OS tells it. One question for the whole page, however many
// screens ask.
import { onOpenPage } from "./where";

/** Who is using the app, as Slice OS knows them. It never includes an email address. */
export type Me = {
  id: string;
  name: string;
  /** True for the app's owners and editors. */
  manager: boolean;
  powers: string[];
  /** The app itself, as Slice OS knows it. */
  app?: { id: string; name: string };
  /** Slice OS's own address, where the app's page and settings are. */
  slice?: string;
};

let asked: Promise<Me | null> | undefined;
/** The signed-in person, or null when Slice OS cannot say. On an open page nobody is asked about. */
export const whoIsHere = (): Promise<Me | null> =>
  onOpenPage()
    ? Promise.resolve(null)
    : (asked ??= fetch("/__slice/me")
        .then((response) => (response.ok ? (response.json() as Promise<Me>) : null))
        .catch(() => null));
