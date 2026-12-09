import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  resolve: {
    // The OAuth library imports WorkerEntrypoint from the Workers runtime; unit tests run in Node.
    alias: {
      "cloudflare:workers": new URL("./tests/stubs/cloudflare-workers.ts", import.meta.url)
        .pathname,
    },
  },
  test: {
    environment: "node",
    // Bundle the OAuth library so the cloudflare:workers alias above applies to it.
    server: { deps: { inline: ["@cloudflare/workers-oauth-provider"] } },
    include: ["src/**/*.test.ts", "apps/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: [
        "src/membership/{auth,api,app-access,domain,repository,contracts,session,google}.ts",
        "src/platform/{access,address,dispatch,mcp,mcp-tool}.ts",
        // Member apps: names, the registry, publishing, sign-in across addresses, the front door.
        "src/member-apps/{rules,registry,publish,service,app-sessions,pass-route,front-door,info,cloud,live,uploads,upload-route}.ts",
        // The app shape: its rules, building a file and building an app.
        "src/app-shape/{rules,compile,build,page}.ts",
        // The server side of the kit: the rules on what an app keeps, applied for every app.
        "src/app-shape/server/index.ts",
        // Files: what a file is from its name, who may do what with it, and its addresses; and
        // Open with: what was handed to which app, who may hand it, and what an app's page may ask.
        "src/files/{rules,service,api,opens,open-records,for-apps}.ts",
        // oauth.ts is left out: its tests run it inside Miniflare, which V8 here cannot measure.
        "src/ai-connections/{activity,connections,consent,status}.ts",
      ],
      reporter: ["text", "json-summary", "html"],
      // Per-module floors from measured authorization scenarios; see docs/testing.md.
      thresholds: {
        "src/membership/auth.ts": { statements: 88, branches: 90, functions: 100, lines: 87 },
        "src/membership/api.ts": { statements: 94, branches: 86, functions: 100, lines: 93 },
        "src/membership/domain.ts": { statements: 99, branches: 94, functions: 100, lines: 99 },
        // Who can open and who runs each app.
        "src/membership/app-access.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        "src/membership/repository.ts": {
          statements: 96,
          branches: 91,
          functions: 100,
          lines: 100,
        },
        // The production sign-in path: Slice sessions and Google sign-in.
        "src/membership/session.ts": { statements: 100, branches: 94, functions: 100, lines: 100 },
        "src/membership/google.ts": { statements: 92, branches: 86, functions: 100, lines: 96 },
        // Which addresses redirect to the launcher's address.
        "src/platform/address.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        // Member apps (docs/member-apps.md): names, the registry, publishing, sign-in across
        // addresses and the front door that answers every app address.
        "src/member-apps/rules.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/member-apps/registry.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        "src/member-apps/service.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        "src/member-apps/app-sessions.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        "src/member-apps/publish.ts": { statements: 100, branches: 97, functions: 100, lines: 100 },
        "src/member-apps/pass-route.ts": {
          statements: 95,
          branches: 95,
          functions: 100,
          lines: 100,
        },
        "src/member-apps/front-door.ts": {
          statements: 95,
          branches: 89,
          functions: 100,
          lines: 98,
        },
        "src/member-apps/info.ts": { statements: 100, branches: 90, functions: 100, lines: 100 },
        // Calls to Cloudflare for an app's server code. Run against a recorded stand-in only.
        "src/member-apps/cloud.ts": { statements: 100, branches: 94, functions: 100, lines: 100 },
        // The builder's kit: what a version made live is called, and one-time upload addresses.
        "src/member-apps/live.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/member-apps/uploads.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        "src/member-apps/upload-route.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        // Files: kinds and names, who may do what with a file, and its addresses.
        "src/files/rules.ts": { statements: 100, branches: 98, functions: 100, lines: 100 },
        "src/files/service.ts": { statements: 97, branches: 96, functions: 92, lines: 99 },
        "src/files/api.ts": { statements: 99, branches: 94, functions: 100, lines: 100 },
        // Open with: who is offered, handed and allowed what; its tables; an app's addresses.
        "src/files/opens.ts": { statements: 99, branches: 95, functions: 97, lines: 100 },
        "src/files/open-records.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        "src/files/for-apps.ts": { statements: 100, branches: 97, functions: 100, lines: 100 },
        // Guarded dispatch for apps and AI tools.
        "src/platform/access.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/platform/dispatch.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/platform/mcp-tool.ts": { statements: 100, branches: 100, functions: 100, lines: 100 },
        "src/platform/mcp.ts": { statements: 92, branches: 88, functions: 81, lines: 93 },
        // AI connection approval, listing and removal.
        "src/ai-connections/consent.ts": {
          statements: 94,
          branches: 83,
          functions: 100,
          lines: 97,
        },
        "src/ai-connections/connections.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        "src/ai-connections/status.ts": {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        "src/ai-connections/activity.ts": {
          statements: 95,
          branches: 90,
          functions: 87,
          lines: 100,
        },
      },
    },
  },
});
