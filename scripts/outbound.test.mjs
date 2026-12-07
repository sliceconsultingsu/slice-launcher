/* global Request */
import assert from "node:assert/strict";
import { test } from "node:test";
import outbound from "../platform/outbound/index.js";

// The outbound Worker: every call a member app's server code makes arrives here.
const asking = { app: "notes", member: "max-member" };
const launcher = (answer = { status: 200, body: { loaded: null } }) => {
  const calls = [];
  return {
    calls,
    OS: {
      history: async (...sent) => {
        calls.push(sent);
        if (answer instanceof Error) throw answer;
        return answer;
      },
      detector: async (...sent) => {
        calls.push(sent);
        if (answer instanceof Error) throw answer;
        return answer;
      },
    },
  };
};
const ask = (url, env, init) => outbound.fetch(new Request(url, init), env);

test("refuses every call that is not Slice's history", async () => {
  const { OS, calls } = launcher();
  for (const url of [
    "https://example.com/",
    "https://sliceos.app/api/history",
    "https://slice.internal/",
    "https://slice.internal/historyx",
    "https://slice.internal/api/membership",
    "https://slice.internal.example.com/history",
  ]) {
    const answer = await ask(url, { OS, asking });
    assert.equal(answer.status, 403, url);
    assert.equal(await answer.text(), "Member apps cannot call other services.");
  }
  assert.equal(calls.length, 0);
});

test("passes a question about the history to the launcher, with what the launcher said about the request", async () => {
  const { OS, calls } = launcher({ status: 200, body: { people: [] } });
  const answer = await ask("https://slice.internal/history/people?q=ana&page=2", { OS, asking });
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await answer.json(), { people: [] });
  assert.deepEqual(calls, [[asking, "/people", "?q=ana&page=2"]]);
  await ask("https://slice.internal/history", { OS, asking });
  assert.deepEqual(calls[1], [asking, "", ""]);
});

test("passes on a refusal as the launcher worded it", async () => {
  const { OS } = launcher({ status: 403, body: { error: "This app cannot be told." } });
  const answer = await ask("https://slice.internal/history/alumni", { OS, asking });
  assert.equal(answer.status, 403);
  assert.deepEqual(await answer.json(), { error: "This app cannot be told." });
});

test("only reads, says nothing of a failure, and refuses while it is not bound to the launcher", async () => {
  const { OS, calls } = launcher();
  const posted = await ask("https://slice.internal/history", { OS, asking }, { method: "POST" });
  assert.equal(posted.status, 405);
  assert.equal(calls.length, 0);
  const failed = await ask("https://slice.internal/history", {
    ...launcher(new Error("D1 is down: secret detail")),
    asking,
  });
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /secret/);
  assert.equal((await ask("https://slice.internal/history", { asking })).status, 403);
});

const post = (body) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: typeof body === "string" ? body : JSON.stringify(body),
});

test("passes a text for the detector to the launcher, with what the launcher said about the request", async () => {
  const scored = { ok: true, summary: { ai_likelihood_percent: 12 } };
  const { OS, calls } = launcher({ status: 200, body: scored });
  const answer = await ask(
    "https://slice.internal/detector",
    { OS, asking },
    post({ text: "hello", marks: true }),
  );
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await answer.json(), scored);
  assert.deepEqual(calls, [[asking, { text: "hello", marks: true }]]);
});

test("passes on the launcher's refusal for the detector as the launcher worded it", async () => {
  const told = { error: "The detector is starting. Try again in a few seconds.", starting: true };
  const { OS } = launcher({ status: 503, body: told });
  const answer = await ask(
    "https://slice.internal/detector",
    { OS, asking },
    post({ text: "hello" }),
  );
  assert.equal(answer.status, 503);
  assert.deepEqual(await answer.json(), told);
});

test("the detector is asked with a POST, in JSON, of at most 420,000 characters", async () => {
  const { OS, calls } = launcher();
  const got = await ask("https://slice.internal/detector", { OS, asking });
  assert.equal(got.status, 405);
  assert.equal(await got.text(), "Ask the detector with a POST.");
  const broken = await ask("https://slice.internal/detector", { OS, asking }, post("{"));
  assert.equal(broken.status, 400);
  assert.equal(await broken.text(), "Send the text as JSON.");
  const long = await ask(
    "https://slice.internal/detector",
    { OS, asking },
    post({ text: "a".repeat(420_000) }),
  );
  assert.equal(long.status, 413);
  assert.equal(await long.text(), "That text is too long.");
  assert.equal(calls.length, 0);
  const full = await ask(
    "https://slice.internal/detector",
    { OS, asking },
    post({ text: "a".repeat(200_000) }),
  );
  assert.equal(full.status, 200);
});

test("says nothing of a failure of the detector, and refuses while not bound to the launcher", async () => {
  const failed = await ask(
    "https://slice.internal/detector",
    { ...launcher(new Error("binding failed: secret detail")), asking },
    post({ text: "hello" }),
  );
  assert.equal(failed.status, 502);
  assert.equal(await failed.text(), "The detector could not be asked just now.");
  const unbound = await ask("https://slice.internal/detector", { asking }, post({ text: "hello" }));
  assert.equal(unbound.status, 403);
});

test("still refuses addresses that only look like the detector's", async () => {
  const { OS, calls } = launcher();
  for (const url of [
    "https://slice.internal/detectorx",
    "https://slice.internal/detector/score",
    "https://slice.internal/detector/",
    "https://example.com/detector",
    "https://detector/score",
  ]) {
    const answer = await ask(url, { OS, asking }, post({ text: "hello" }));
    assert.equal(answer.status, 403, url);
    assert.equal(await answer.text(), "Member apps cannot call other services.");
  }
  assert.equal(calls.length, 0);
});
