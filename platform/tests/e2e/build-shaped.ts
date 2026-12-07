// slice-e2e-only: this file is never an application/Worker entry point.
//
// Builds the app shape's starter with the code that builds an app when it is published, and
// prints it as JSON for app-shape.spec.ts, with the browser rules an app's address has. It runs
// under tsx, like server.ts, because the build's imports are ones Playwright's own loader cannot
// follow.
import { buildApp } from "../../src/app-shape/build";
import { KIT, KIT_FILES, KIT_FONTS } from "../../src/app-shape/rules";
import { listStarter, starter } from "../../src/app-shape/starter";
import { appPolicy } from "../../src/member-apps/front-door";
import { limits } from "../../src/member-apps/publish";

// One screen more than the starter has, for the kit's part that reads a profile from Slice OS.
// It is not in the app's bar: a screen reached by its address.
const PEOPLE = `import { Page, Profile, useMe, useScreen } from "@slice/kit";

export default function People() {
  const me = useMe();
  // /people shows the person signed in; /people?id=<member ID> would need a part of its own.
  const other = new URLSearchParams(window.location.search).get("id");
  useScreen();
  return (
    <Page title="Profile">
      <Profile id={other ?? me?.id} />
    </Page>
  );
}
`;
const app = buildApp(
  [
    ...starter("Kickoff checklist", "What to do before a project starts."),
    { path: "screens/people.tsx", text: PEOPLE },
  ],
  limits(false),
);
// The starter that keeps a shared list on Slice OS, with its server code built as it is uploaded.
const list = buildApp(listStarter("Team list", "What the team still has to do."), {
  ...limits(false),
  server: true,
});
const sent = (files: typeof app.built) =>
  files.map((file) => ({
    path: file.path,
    type: file.type,
    base64: Buffer.from(file.body).toString("base64"),
  }));
process.stdout.write(
  JSON.stringify({
    kit: KIT,
    kitFiles: KIT_FILES,
    kitFonts: KIT_FONTS,
    policy: appPolicy(),
    // The rules on the one answer that may be framed: the app's page, under Slice OS's bar.
    framedPolicy: appPolicy("https://slice-e2e-only.test"),
    screens: app.screens,
    files: sent(app.built),
    list: { screens: list.screens, files: sent(list.built), server: list.server },
  }),
);
