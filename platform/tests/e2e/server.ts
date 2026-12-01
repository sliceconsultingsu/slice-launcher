// slice-e2e-only: this file is never an application/Worker entry point.
import { createServer } from "node:http";
import { rm } from "node:fs/promises";
import { createServer as createViteServer } from "vite";
import react from "@vitejs/plugin-react";
import { createLocalJWKSet, exportJWK } from "jose";
import { verifyIdentity } from "../../src/membership/auth";
import { errorResponse, membershipRequest } from "../../src/membership/api";
import { Repository } from "../../src/membership/repository";
import { filesRequest } from "../../src/member-apps/files-route";
import { appInfo } from "../../src/member-apps/info";
import { MemberApps } from "../../src/member-apps/service";
import { memoryFiles } from "../member-apps/memory-files";
import { database, migrate, reset } from "../database";
import { authConfig, keyPair, createIdentityKey } from "./identity";

import { workspacePort } from "../../workspace-ports";
const port = workspacePort(100, 4173);

const fixture = await database();
await migrate(fixture.db);
await reset(fixture.db);
const repo = new Repository(fixture.db);
// Member apps in the harness live under a made-up host; nothing is served there. Their files go
// to an in-memory store.
const APP_HOST = "apps.slice-e2e-only.test";
const memberApps = new MemberApps({
  repository: repo,
  files: memoryFiles(),
  origin: `https://${APP_HOST}`,
  // slice-e2e-only: stands in for Cloudflare, so an app can be published with server code and
  // tools. Nothing is uploaded and no server code ever runs here.
  cloud: { ensureDatabase: async () => "e2e-only", uploadServer: async () => {} },
});
await createIdentityKey();
const pair = await keyPair();
const keys = createLocalJWKSet({
  keys: [{ ...(await exportJWK(pair.publicKey)), kid: "slice-e2e-only" }],
});
const vite = await createViteServer({
  configFile: false,
  root: process.cwd(),
  plugins: [react()],
  server: { middlewareMode: true, fs: { deny: ["**/.e2e/**", "**/.env*", "**/*.{crt,pem}"] } },
  appType: "custom",
});
const server = createServer(async (req, res) => {
  try {
    if (
      req.url?.startsWith("/api/membership") ||
      req.url?.startsWith("/api/member-apps/") ||
      req.url === "/__e2e/member-app"
    ) {
      const body =
        req.method === "POST"
          ? await new Promise<string>((resolve, reject) => {
              let content = "";
              req.on("data", (chunk) => {
                content += chunk;
                if (content.length > 262144) req.destroy(new Error("oversized test request"));
              });
              req.on("end", () => resolve(content));
              req.on("error", reject);
            })
          : undefined;
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers))
        if (value) headers.set(name, Array.isArray(value) ? value.join(",") : value);
      const request = new Request(`http://127.0.0.1:${port}${req.url}`, {
        method: req.method,
        headers,
        body,
      });
      let response: Response;
      try {
        // Exactly the production cryptographic verifier; no email/header/unsigned bypass.
        const identity = await verifyIdentity(request, authConfig, keys);
        const info = /^\/api\/member-apps\/([a-z][a-z0-9-]{2,31})$/.exec(req.url ?? "");
        const files = /^\/api\/member-apps\/([a-z][a-z0-9-]{2,31})\/files(?:\?.*)?$/.exec(
          req.url ?? "",
        );
        if (info) response = Response.json(await appInfo(identity, repo, info[1]));
        else if (files)
          response = await filesRequest(request, identity, files[1], { service: memberApps });
        else if (req.url === "/__e2e/member-app") {
          // slice-e2e-only: stands in for a member's AI creating and publishing an app.
          const { id, preview, again, replaces, ...bundle } = JSON.parse(body ?? "{}");
          // A preview, or a version sent with "again", is a further version of an app that
          // exists; anything else creates it.
          if (!preview && !again)
            await memberApps.create(identity, {
              id,
              name: bundle.name,
              description: bundle.description,
            });
          response = Response.json(
            await memberApps.publish(identity, id, bundle, { preview, replaces }),
          );
        } else response = await membershipRequest(request, identity, repo, { appHost: APP_HOST });
      } catch (error) {
        response = errorResponse(error);
      }
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    } else if (
      req.url === "/" ||
      req.url === "/account" ||
      req.url === "/connect-ai" ||
      /^\/build\/[a-z][a-z0-9-]{2,31}$/.test(req.url ?? "") ||
      /^\/apps\/[a-z][a-z0-9-]{0,39}(?:\/[a-z0-9-]+)*$/.test(req.url ?? "") ||
      /^\/about\/[a-z][a-z0-9-]{0,39}$/.test(req.url ?? "") ||
      /^\/people\/[\w-]{1,80}$/.test(req.url ?? "")
    ) {
      const html = await vite.transformIndexHtml(
        req.url ?? "/",
        `<!doctype html><html lang="en"><head><meta charset="UTF-8"><title>Slice synthetic browser tests</title></head><body><div id="root"></div><script type="module" src="/tests/e2e/main.tsx"></script></body></html>`,
      );
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end(html);
    } else
      vite.middlewares(req, res, () => {
        res.writeHead(404);
        res.end();
      });
  } catch {
    res.writeHead(500);
    res.end("Synthetic harness error");
  }
});
server.listen(port, "127.0.0.1");
async function close() {
  server.close();
  await vite.close();
  await fixture.runtime.dispose();
  await rm(new URL("../../.e2e/identity-key.pem", import.meta.url), { force: true });
  process.exit(0);
}
process.on("SIGINT", () => void close());
process.on("SIGTERM", () => void close());
