import assert from "node:assert/strict";
import { test } from "node:test";
import { ACTIONS_APP_ID, readFacts, testedBy } from "./tested-tree.mjs";

const repository = "sliceconsultingsu/slice-launcher";
const sha = "a".repeat(40);
const head = "b".repeat(40);
const tree = "c".repeat(40);
const pull = {
  number: 7,
  merged_at: "2026-11-30T21:44:00Z",
  merge_commit_sha: sha,
  base: { ref: "main", repo: { full_name: repository } },
  head: { sha: head },
};
const passed = {
  name: "validate",
  app: { id: ACTIONS_APP_ID },
  status: "completed",
  conclusion: "success",
};
const facts = (changed = {}) => ({
  repository,
  sha,
  pulls: [pull],
  trees: { [sha]: tree, [head]: tree },
  runs: { [head]: [passed] },
  ...changed,
});

test("a squash merge of files that passed the required check need not be tested again", () => {
  const result = testedBy(facts());
  assert.equal(result.tested, true);
  assert.equal(result.pull, 7);
});

test("files that differ from what the pull request tested are tested again", () => {
  // The branch was behind main when it merged, so main's files are not the ones tested.
  const result = testedBy(facts({ trees: { [sha]: tree, [head]: "d".repeat(40) } }));
  assert.equal(result.tested, false);
  assert.match(result.reason, /does not have the same files/);
});

test("a commit no merged pull request made is tested", () => {
  for (const pulls of [
    [],
    undefined,
    [{ ...pull, merged_at: null }],
    [{ ...pull, merge_commit_sha: "e".repeat(40) }],
    [{ ...pull, base: { ref: "release", repo: { full_name: repository } } }],
    [{ ...pull, base: { ref: "main", repo: { full_name: "someone/fork" } } }],
  ])
    assert.equal(testedBy(facts({ pulls })).tested, false);
});

test("the required check must be there, finished and passed, from GitHub Actions", () => {
  for (const runs of [
    [],
    [{ ...passed, conclusion: "failure" }],
    [{ ...passed, conclusion: "skipped" }],
    [{ ...passed, status: "in_progress", conclusion: null }],
    [{ ...passed, name: "checks" }],
    // A check of the same name reported by anything other than GitHub Actions does not count.
    [{ ...passed, app: { id: 1 } }],
    // A later run of the check that did not pass undoes an earlier pass.
    [passed, { ...passed, conclusion: "cancelled" }],
  ])
    assert.equal(testedBy(facts({ runs: { [head]: runs } })).tested, false, JSON.stringify(runs));
  assert.equal(testedBy(facts({ runs: {} })).tested, false);
});

test("not being able to read the commit means it is tested", () => {
  assert.equal(testedBy(facts({ trees: {} })).tested, false);
  assert.equal(testedBy(facts({ trees: undefined })).tested, false);
});

test("the facts are read for the commit and for each pull request that made it", async () => {
  const asked = [];
  const answers = {
    [`/repos/${repository}/git/commits/${sha}`]: { tree: { sha: tree } },
    [`/repos/${repository}/commits/${sha}/pulls?per_page=100`]: [
      pull,
      // A pull request that only mentions the commit is not read any further.
      { ...pull, number: 8, merge_commit_sha: "e".repeat(40), head: { sha: "f".repeat(40) } },
    ],
    [`/repos/${repository}/git/commits/${head}`]: { tree: { sha: tree } },
    [`/repos/${repository}/commits/${head}/check-runs?check_name=validate&filter=latest&per_page=100`]:
      { check_runs: [passed] },
  };
  const read = await readFacts(repository, sha, async (path) => {
    asked.push(path);
    assert.ok(path in answers, path);
    return answers[path];
  });
  assert.equal(asked.length, 4);
  assert.equal(testedBy(read).tested, true);
});
