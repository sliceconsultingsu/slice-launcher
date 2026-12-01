import catalog from "../platform/catalog.generated.json";
import type { AppDescriptor } from "../platform/contracts";

/** Catalog entry plus the icon path that `pnpm apps:sync` publishes. */
export interface LauncherApp extends AppDescriptor {
  /** Null for an app a member made that has no icon of its own (packages/ui AppIcon). */
  icon: string | null;
}

export const apps: readonly LauncherApp[] = catalog;

const idPattern = /^[a-z][a-z0-9-]{0,39}$/;

export function getAppUrl(app: Pick<AppDescriptor, "id">): string {
  if (!idPattern.test(app.id)) throw new Error("Invalid application ID");
  return `/apps/${app.id}`;
}

const REPOSITORY = "https://github.com/sliceconsultingsu/slice-launcher";

/**
 * Where a built-in app's code is, and the record of what changed in it: its folder in the
 * launcher's repository. A member app keeps both on Slice instead (docs/member-apps.md).
 */
export function getSourceUrls(app: Pick<AppDescriptor, "id">): { code: string; history: string } {
  if (!idPattern.test(app.id)) throw new Error("Invalid application ID");
  return {
    code: `${REPOSITORY}/tree/main/platform/apps/${app.id}`,
    history: `${REPOSITORY}/commits/main/platform/apps/${app.id}`,
  };
}

/** The app's own page: its guide for everyone who can open it, its settings for its owners. */
export function getAboutUrl(app: Pick<AppDescriptor, "id">): string {
  if (!idPattern.test(app.id)) throw new Error("Invalid application ID");
  return `/about/${app.id}`;
}
