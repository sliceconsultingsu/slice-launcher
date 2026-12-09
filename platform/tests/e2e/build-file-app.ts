// slice-e2e-only: this file is never an application/Worker entry point.
//
// Builds a made-up app that opens a person's files, with the code that builds an app when it is
// published, and prints it as JSON for open-with.spec.ts. Its one screen of its own is the
// example the builder's guide hands an AI (filesGuide), so the guide's example is what runs in
// the browser. It runs under tsx, like server.ts, because the build's imports are ones
// Playwright's own loader cannot follow. Its one argument is the address of the page that
// frames the app, which the app's browser rules name.
import { buildApp } from "../../src/app-shape/build";
import { KIT, KIT_FILES, KIT_FONTS } from "../../src/app-shape/rules";
import { starter } from "../../src/app-shape/starter";
import { appPolicy } from "../../src/member-apps/front-door";
import { filesGuide } from "../../src/member-apps/guide";
import { limits } from "../../src/member-apps/publish";

const screen = /^screens\/home\.tsx:\n\n```\n([\s\S]*?)\n```/m.exec(
  filesGuide({ enabled: true }),
)?.[1];
if (!screen) throw new Error("The guide about opening files has no example screen.");
const source = starter("Sheets example", "Opens a table as text. Made up for a test.").map(
  (file) =>
    file.path === "screens/home.tsx"
      ? { ...file, text: screen }
      : file.path === "app.json"
        ? {
            ...file,
            text: JSON.stringify({ ...JSON.parse(file.text ?? "{}"), opens: ["csv"] }),
          }
        : file,
);
const app = buildApp(source, limits(false));
process.stdout.write(
  JSON.stringify({
    kit: KIT,
    kitFiles: KIT_FILES,
    kitFonts: KIT_FONTS,
    policy: appPolicy(),
    framedPolicy: appPolicy(process.argv[2] ?? null),
    opens: app.opens,
    screens: app.screens,
    source,
    files: app.built.map((file) => ({
      path: file.path,
      type: file.type,
      base64: Buffer.from(file.body).toString("base64"),
    })),
  }),
);
