// slice-e2e-only: this file is never an application/Worker entry point.
//
// Builds the app shape's starter with the code that builds an app when it is published, and
// prints it as JSON for app-shape.spec.ts, with the browser rules an app's address has. It runs
// under tsx, like server.ts, because the build's imports are ones Playwright's own loader cannot
// follow.
import { buildApp } from "../../src/app-shape/build";
import { KIT, KIT_FILES, KIT_FONTS } from "../../src/app-shape/rules";
import { starter } from "../../src/app-shape/starter";
import { appPolicy } from "../../src/member-apps/front-door";
import { limits } from "../../src/member-apps/publish";

const app = buildApp(
  starter("Kickoff checklist", "What to do before a project starts."),
  limits(false),
);
process.stdout.write(
  JSON.stringify({
    kit: KIT,
    kitFiles: KIT_FILES,
    kitFonts: KIT_FONTS,
    policy: appPolicy(),
    // The rules on the one answer that may be framed: the app's page, under Slice OS's bar.
    framedPolicy: appPolicy("https://slice-e2e-only.test"),
    screens: app.screens,
    files: app.built.map((file) => ({
      path: file.path,
      type: file.type,
      base64: Buffer.from(file.body).toString("base64"),
    })),
  }),
);
