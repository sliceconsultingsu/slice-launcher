// slice-e2e-only: this file is never an application/Worker entry point.
//
// Builds an app with a screen open to people outside Slice, with the code that builds an app
// when it is published, and prints it as JSON for open-screen.spec.ts. The open screen and the
// server code are the builder's guide's own example, as an AI is handed it. It runs under tsx,
// like build-shaped.ts.
import { buildApp } from "../../src/app-shape/build";
import { KIT, KIT_FILES, KIT_FONTS } from "../../src/app-shape/rules";
import { starter } from "../../src/app-shape/starter";
import { appPolicy } from "../../src/member-apps/front-door";
import { openGuide } from "../../src/member-apps/guide";
import { limits } from "../../src/member-apps/publish";

const told = openGuide({ enabled: true, server: true });
const example = (path: string) => {
  const found = new RegExp(
    `^${path.replace(".", "\\.")}:\\n\\n\`\`\`\\n([\\s\\S]*?)\\n\`\`\``,
    "m",
  ).exec(told);
  if (!found) throw new Error(`The guide has no example named ${path}.`);
  return { path, text: found[1] };
};
const app = buildApp(
  [
    ...starter("Info night", "A sign-up sheet for the fall info night."),
    example("open/sign-up.tsx"),
    example("server.ts"),
  ],
  { ...limits(false), server: true },
);
process.stdout.write(
  JSON.stringify({
    kit: KIT,
    kitFiles: KIT_FILES,
    kitFonts: KIT_FONTS,
    policy: appPolicy(),
    openScreens: app.openScreens,
    files: app.built.map((file) => ({
      path: file.path,
      type: file.type,
      base64: Buffer.from(file.body).toString("base64"),
    })),
    server: app.server,
  }),
);
