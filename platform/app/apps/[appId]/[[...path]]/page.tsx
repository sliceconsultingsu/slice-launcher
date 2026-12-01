import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { platform } from "../../../../src/platform/runtime";
import { MembershipError } from "../../../../src/membership/contracts";
import { AppPageFrame } from "../../../../src/lib/app-bar";
import { apps, getAboutUrl } from "../../../../src/lib/apps";
import { workspaceUrl } from "../../../../src/lib/member-app-model";
import { movedApps } from "../../../../src/platform/moved-runtime";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AppPage({
  params,
  searchParams,
}: {
  params: Promise<{ appId: string; path?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { appId, path = [] } = await params;
  // An app that has moved to a member app: every old address leads to the app that replaced it.
  const movedTo = movedApps().get(appId);
  if (movedTo) redirect(workspaceUrl(movedTo));
  // Only the signed assertion is trusted; this synthetic URL is not used for writes.
  const request = new Request("https://slice.internal/", { headers: await headers() });
  let content;
  try {
    content = await platform().page(request, appId, { path, searchParams: await searchParams });
  } catch (error) {
    if (error instanceof MembershipError) {
      if (error.status === 404) notFound();
      // An active member who is not on this app is told so, and who to ask, on the app's page.
      if (error.reason === "no-app-access") redirect(getAboutUrl({ id: appId }));
      if (error.status === 401 || error.status === 403) redirect("/account");
    }
    throw error;
  }
  // Every built-in app is shown by this page, so every one gets the bar: an app adds nothing.
  const name = apps.find((app) => app.id === appId)?.name ?? appId;
  // The slim bar a member app's workspace has, in place of the launcher's header.
  return <AppPageFrame app={{ id: appId, name }}>{content}</AppPageFrame>;
}
