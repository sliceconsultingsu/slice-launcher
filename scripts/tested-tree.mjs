// Whether the files of the commit being released are exactly the files a pull request's required
// check passed on. A squash merge of an up-to-date branch gives main a new commit with the same
// files (the same Git tree) as the pull request's last commit, so the release need not test them
// again. Anything else (a branch that was behind, a push that was never a pull request, a check
// that did not pass, a question GitHub could not answer) is "not tested", and the release then
// runs every test itself. This never fails a release and never lets one skip its tests on a guess.
import { appendFileSync } from "node:fs";
import process from "node:process";
import { pathToFileURL } from "node:url";

/** The required check's name, and the GitHub app whose result counts (GitHub Actions). */
export const REQUIRED_CHECK = "validate";
export const ACTIONS_APP_ID = 15368;

/**
 * Decides from facts already read from GitHub. `trees` maps a commit to its tree, and `runs` maps
 * a pull request's last commit to the latest runs of the required check on it.
 */
export function testedBy({ repository, sha, pulls, trees, runs }) {
  const tree = trees?.[sha];
  if (!tree) return { tested: false, reason: "The commit's files could not be read." };
  const merged = (pulls ?? []).filter(
    (pull) =>
      pull?.merged_at &&
      pull.merge_commit_sha === sha &&
      pull.base?.ref === "main" &&
      pull.base?.repo?.full_name === repository,
  );
  if (merged.length === 0)
    return { tested: false, reason: "No merged pull request made this commit." };
  for (const pull of merged) {
    const head = pull.head?.sha;
    if (!head || trees[head] !== tree) continue;
    const checks = (runs?.[head] ?? []).filter(
      (run) => run?.name === REQUIRED_CHECK && run.app?.id === ACTIONS_APP_ID,
    );
    const passed =
      checks.length > 0 &&
      checks.every((run) => run.status === "completed" && run.conclusion === "success");
    if (passed)
      return {
        tested: true,
        pull: pull.number,
        reason: `Pull request #${pull.number} passed "${REQUIRED_CHECK}" on these exact files.`,
      };
    return {
      tested: false,
      reason: `Pull request #${pull.number} has these files, but "${REQUIRED_CHECK}" did not pass on them.`,
    };
  }
  return {
    tested: false,
    reason: "The merged pull request's last commit does not have the same files as this commit.",
  };
}

/** Reads the facts `testedBy` needs. `get` answers a GitHub API path with parsed JSON. */
export async function readFacts(repository, sha, get) {
  const trees = { [sha]: (await get(`/repos/${repository}/git/commits/${sha}`)).tree.sha };
  const pulls = await get(`/repos/${repository}/commits/${sha}/pulls?per_page=100`);
  const runs = {};
  for (const pull of pulls) {
    const head = pull.head?.sha;
    if (!head || pull.merge_commit_sha !== sha || trees[head]) continue;
    trees[head] = (await get(`/repos/${repository}/git/commits/${head}`)).tree.sha;
    runs[head] = (
      await get(
        `/repos/${repository}/commits/${head}/check-runs?check_name=${REQUIRED_CHECK}&filter=latest&per_page=100`,
      )
    ).check_runs;
  }
  return { repository, sha, pulls, trees, runs };
}

async function main() {
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: sha, GITHUB_TOKEN: token } = process.env;
  let result;
  try {
    if (!repository || !/^[0-9a-f]{40}$/.test(sha ?? "") || !token)
      throw new Error("The repository, commit or token is missing.");
    const get = async (path) => {
      const response = await fetch(`https://api.github.com${path}`, {
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${token}`,
          "x-github-api-version": "2022-11-28",
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
      return response.json();
    };
    result = testedBy(await readFacts(repository, sha, get));
  } catch (error) {
    // Not knowing is not a reason to stop a release: it runs the tests instead.
    result = { tested: false, reason: `Could not tell: ${error.message}` };
  }
  const tested = result.tested === true;
  // The reason holds what GitHub answered, so it goes to the job's log and nowhere else. What is
  // written to the runner's files is one of two fixed lines.
  process.stdout.write(`${tested ? "Tests skipped." : "Tests will run."} ${result.reason}\n`);
  if (process.env.GITHUB_OUTPUT)
    appendFileSync(process.env.GITHUB_OUTPUT, tested ? "tested=true\n" : "tested=false\n");
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      tested
        ? "Tests skipped: a pull request passed the required check on these exact files.\n"
        : "Tests will run: these files were not shown to have passed on a pull request. The reason is in this job's log.\n",
    );
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main();
