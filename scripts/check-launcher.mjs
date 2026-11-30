import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { setTimeout as delay } from "node:timers/promises";
import process from "node:process";
import console from "node:console";
import { pathToFileURL } from "node:url";

class RolloutPending extends Error {}
/** A page asset answered 404: the one asset failure that a release still switching over explains. */
class AssetMissing extends Error {}

export async function checkLauncher(
  baseUrl,
  {
    signal,
    expectedRelease,
    timeoutMs = 30000,
    retryDelayMs = 500,
    requireSecurityHeaders = false,
  } = {},
) {
  const base = new URL(baseUrl);
  const request = (path) => {
    const target = new URL(path, base);
    assert.equal(target.origin, base.origin, "Assets must use the same origin");
    return fetch(target, {
      redirect: "error",
      signal: AbortSignal.any([AbortSignal.timeout(5000), ...(signal ? [signal] : [])]),
      headers: { "User-Agent": "slice-launcher-smoke/1.0" },
    });
  };

  const deadline = Date.now() + timeoutMs;
  while (true) {
    try {
      const health = await request("/api/health");
      if ([404, 502, 503, 504].includes(health.status)) {
        await health.body?.cancel();
        throw new RolloutPending("Health route is propagating");
      }
      assert.equal(health.status, 200, "Health endpoint must return 200");
      const body = await health.json();
      assert.equal(body.status, "ok");
      if (expectedRelease && body.release !== expectedRelease) {
        throw new RolloutPending("Intended release is not serving yet");
      }
      break;
    } catch (error) {
      // Startup connection failures and an explicitly old/transient route are retryable.
      // Authentication, malformed JSON, and unexpected responses fail immediately.
      if (
        signal?.aborted ||
        Date.now() >= deadline ||
        !(
          error instanceof RolloutPending ||
          (error instanceof TypeError && error.cause?.code === "ECONNREFUSED")
        )
      )
        throw error;
      await delay(retryDelayMs, undefined, { signal });
    }
  }

  // While a release switches over, the old and new Worker versions both answer for a few seconds.
  // A page written by one can name a file that only the other has, so that file answers 404
  // although the release is healthy. Only that case reads the page again, in a window of its own
  // as long as the health check's. One read of the page must have every asset it names.
  const readPageAndAssets = async () => {
    const page = await request("/");
    assert.equal(page.status, 200, "Launcher page must return 200");
    assert.match(page.headers.get("content-type") ?? "", /text\/html/);
    // Off by default so the same check still accepts older releases as rollback targets.
    if (requireSecurityHeaders) {
      const policy = page.headers.get("content-security-policy") ?? "";
      assert.match(policy, /default-src 'self'/, "Pages must limit where they load from");
      assert.match(policy, /frame-ancestors 'none'/, "Pages must forbid framing");
      assert.equal(page.headers.get("x-content-type-options"), "nosniff");
      assert.match(page.headers.get("strict-transport-security") ?? "", /max-age=\d+/);
    }
    const html = await page.text();
    // "App Launcher" is the name releases carried before the rename to Slice OS. A rollback runs
    // this check against those older releases, so both names pass.
    assert.match(html, /Slice OS|App Launcher/, "Page must carry the Slice OS name");

    const assets = new Map();
    for (const tag of html.matchAll(/<(?:link|script)\b[^>]*>/gi)) {
      const url = tag[0].match(/(?:href|src)="([^"]+)"/i)?.[1];
      const normalizedTag = tag[0].toLowerCase();
      if (!url || !url.startsWith("/") || url.startsWith("//")) continue;
      if (normalizedTag.startsWith("<link") && /rel="stylesheet"/i.test(tag[0]))
        assets.set(url, "text/css");
      if (normalizedTag.startsWith("<script") && /\bsrc=/i.test(tag[0]))
        assets.set(url, "javascript");
    }
    assert.ok([...assets.values()].includes("text/css"), "Page must reference a stylesheet");
    assert.ok([...assets.values()].includes("javascript"), "Page must reference its JavaScript");
    for (const [url, type] of assets) {
      const response = await request(url);
      if (response.status === 404) {
        await response.body?.cancel();
        throw new AssetMissing(`Asset failed: ${url} answered 404`);
      }
      assert.equal(response.status, 200, `Asset failed: ${url}`);
      assert.ok(
        (response.headers.get("content-type") ?? "").includes(type),
        `Wrong asset type: ${url}`,
      );
      assert.ok((await response.text()).length > 0, `Empty asset: ${url}`);
    }
    return assets;
  };

  const pageDeadline = Date.now() + timeoutMs;
  let assets;
  let reported;
  while (!assets) {
    try {
      assets = await readPageAndAssets();
    } catch (error) {
      // A wrong type, an empty file, a redirect, another origin or any other status fails at once.
      if (!(error instanceof AssetMissing) || signal?.aborted || Date.now() >= pageDeadline)
        throw error;
      // Said once per missing file, so the log of a real release shows whether this happened.
      if (reported !== error.message)
        console.log(`${error.message}. Reading the page again while the release switches over.`);
      reported = error.message;
      await delay(retryDelayMs, undefined, { signal });
    }
  }
  console.log(
    `Launcher page, health endpoint, and ${assets.size} assets passed at ${base.origin}.`,
  );
}

/**
 * The page framework's image endpoint must be closed. Slice does not use it, and left open it
 * redirects to whatever address it is given. Checked on the compiled Worker in the smoke test.
 */
export async function checkImageEndpointClosed(baseUrl, { signal } = {}) {
  // The framework decodes the path and ignores repeated and trailing slashes before matching.
  const paths = [
    "/_next/image",
    "/_next//image/",
    "/_vinext/image",
    "/_next/%69mage",
    "/%5Fnext/image",
  ];
  for (const path of paths) {
    for (const target of ["%2Fslice-logo.png", "%2F.%2F%2Fexample.com"]) {
      const response = await fetch(new URL(`${path}?url=${target}&w=64&q=75`, baseUrl), {
        redirect: "manual",
        signal: AbortSignal.any([AbortSignal.timeout(5000), ...(signal ? [signal] : [])]),
      });
      await response.body?.cancel();
      assert.equal(response.status, 404, `The image endpoint must be closed: ${path}`);
      assert.equal(response.headers.get("location"), null, "A closed endpoint must not redirect");
    }
  }
  console.log("Image endpoint is closed.");
}

async function checkAnonymousDenied(
  baseUrl,
  path,
  { retryDelayMs = 1000, timeoutMs = 30000 } = {},
) {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    const response = await fetch(new URL(path, baseUrl), {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers:
        path === "/mcp"
          ? { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }
          : {},
      ...(path === "/mcp"
        ? {
            method: "POST",
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
          }
        : {}),
    });
    // The previous Worker version has no membership route during initial propagation.
    // Retry only that 404; successful data access or any other auth result fails immediately.
    if (response.status === 404 && Date.now() < deadline) {
      await response.body?.cancel();
      await delay(retryDelayMs);
      continue;
    }
    assert.equal(response.status, 401, "Anonymous requests must not access membership data");
    assert.match(response.headers.get("content-type") ?? "", /application\/json/);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    // Slice's own AI sign-in adds an OAuth challenge; when present it must point back here.
    if (response.headers.get("www-authenticate")) {
      const target = challengeMetadata(response, baseUrl);
      assert.ok(
        target.pathname.startsWith("/.well-known/oauth-protected-resource"),
        "Unexpected OAuth metadata path",
      );
    }
    await response.body?.cancel();
    console.log("Protected API refuses anonymous requests: " + path);
    return;
  }
}

export function checkMembershipDenied(baseUrl, options) {
  return checkAnonymousDenied(baseUrl, "/api/membership", options);
}
export function checkMcpDenied(baseUrl, options) {
  return checkAnonymousDenied(baseUrl, "/mcp", options);
}

/** The challenge's metadata address, which must stay on the launcher's own origin. */
function challengeMetadata(response, baseUrl) {
  const challenge = response.headers.get("www-authenticate") || "";
  assert.match(challenge, /^Bearer\s/i);
  const metadata = /resource_metadata="([^"]+)"/i.exec(challenge)?.[1];
  assert.ok(metadata, "OAuth challenge must advertise resource metadata");
  const target = new URL(metadata);
  assert.equal(
    target.origin,
    new URL(baseUrl).origin,
    "OAuth metadata must stay on the protected origin",
  );
  return target;
}

async function readMetadata(target) {
  const info = await fetch(target, { redirect: "error", signal: AbortSignal.timeout(5000) });
  assert.equal(info.status, 200, "OAuth metadata must be available");
  const reader = info.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      assert.ok(bytes <= 16384, "OAuth metadata exceeds bound");
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel();
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/**
 * Unauthenticated requests must never reach private data. Slice runs its own sign-in: the
 * launcher shell is public, the membership API refuses anyone without a Slice session, and /mcp
 * answers with Slice's OAuth challenge, whose metadata stays on this origin. A redirect anywhere
 * (for example to a re-enabled Cloudflare Access) fails the check.
 */
export async function checkSignInBoundary(baseUrl) {
  const origin = new URL(baseUrl).origin;
  const get = (path) =>
    fetch(new URL(path, baseUrl), { redirect: "manual", signal: AbortSignal.timeout(5000) });

  const page = await get("/");
  await page.body?.cancel();
  assert.equal(page.status, 200, "The launcher shell must be served by the app");

  const api = await get("/api/membership");
  await api.body?.cancel();
  assert.equal(api.status, 401, "The membership API must refuse requests without a session");
  assert.equal(api.headers.get("www-authenticate"), null, "The membership API is not OAuth");
  assert.match(api.headers.get("content-type") ?? "", /application\/json/);
  assert.match(api.headers.get("cache-control") ?? "", /no-store/);

  const mcp = await get("/mcp");
  await mcp.body?.cancel();
  assert.equal(mcp.status, 401, "/mcp must answer with Slice's OAuth challenge");
  const target = challengeMetadata(mcp, baseUrl);
  assert.ok(
    target.pathname.startsWith("/.well-known/oauth-protected-resource"),
    "Unexpected OAuth metadata path",
  );
  const data = await readMetadata(target);
  assert.deepEqual(data.authorization_servers, [origin], "Unexpected OAuth authorization server");
  assert.equal(data.resource, `${origin}/mcp`, "Unexpected OAuth resource");
  console.log("Sign-in boundary passed: public shell, 401 API, Slice OAuth on /mcp.");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  assert.ok(process.argv[2], "Usage: node scripts/check-launcher.mjs <base-url>");
  await checkLauncher(process.argv[2], { expectedRelease: process.env.EXPECTED_RELEASE_SHA });
  await checkSignInBoundary(process.argv[2]);
  await checkMembershipDenied(process.argv[2]);
  // Forward releases must expose MCP behind Slice's AI sign-in. Older verified rollback targets
  // predate this route and retain their original checks.
  if (process.env.SLICE_MCP_REQUIRED === "true") await checkMcpDenied(process.argv[2]);
}
