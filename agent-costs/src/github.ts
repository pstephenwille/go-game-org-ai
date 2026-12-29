import { execFileSync } from "node:child_process";
import type { PostedComment } from "./cost-summary.ts";
import type { MergeCommand, Session } from "./session.ts";
import type { Merge } from "./split.ts";

const OWNER = "pstephenwille";
const CODE_REPOS = [
  "go-game-engine",
  "go-game-players",
  "go-game-gameplay",
  "go-game-fe",
  "go-game-help-bot",
];
/** Work on these isn't part of the next code change, so their merges end it without a comment. */
const OTHER_REPOS = ["go-game-domain", "go-game-org-ai"];
const MOST_RECENT_PULL_REQUESTS = 100;
const MOST_COMMENTED_PULL_REQUESTS = 1000;
/** The clocks of GitHub and this computer differ a little. */
const CLOCK_DIFFERENCE_IN_MILLISECONDS = 5_000;
const LONGEST_WAIT_FOR_MERGE_IN_MILLISECONDS = 60 * 60_000;
const SELECTS_NO_PULL_REQUEST = /\bgh\s+pr\s+merge\s*(?:$|[-;&|\n$"'])/;

interface MergedPullRequest {
  number: number;
  url: string;
  headRefName: string;
  mergedAt: string;
  mergedBy: { is_bot: boolean } | null;
}

function runGh(...ghArguments: string[]): string {
  return execFileSync("gh", ghArguments, { encoding: "utf8" });
}

function listMerged(repo: string): MergedPullRequest[] {
  return JSON.parse(
    runGh(
      "pr",
      "list",
      "--repo",
      `${OWNER}/${repo}`,
      "--state",
      "merged",
      "--limit",
      String(MOST_RECENT_PULL_REQUESTS),
      "--json",
      "number,url,headRefName,mergedAt,mergedBy",
    ),
  );
}

function isDuring(
  { at, endedAt = at + LONGEST_WAIT_FOR_MERGE_IN_MILLISECONDS }: MergeCommand,
  { mergedAt }: MergedPullRequest,
): boolean {
  const time = Date.parse(mergedAt);
  return (
    at - CLOCK_DIFFERENCE_IN_MILLISECONDS <= time &&
    time <= endedAt + CLOCK_DIFFERENCE_IN_MILLISECONDS
  );
}

/**
 * Another session may merge at the same time, so a number or a variable is not
 * enough by itself. While nobody knows when the command ends, a variable could
 * stand for anything merged since, so it matches nothing yet.
 */
function isMergedBy(
  { command, endedAt }: MergeCommand,
  { number, url, headRefName }: MergedPullRequest,
  sessionText: string,
): boolean {
  const words = command.split(/[\s;&|"']+/);
  if (words.includes(headRefName) || words.includes(url)) return true;
  const cameUp = sessionText.includes(url) || sessionText.includes(headRefName);
  const mayStandForIt =
    endedAt !== undefined && SELECTS_NO_PULL_REQUEST.test(command);
  return cameUp && (words.includes(String(number)) || mayStandForIt);
}

export function findMergesOf({ mergeCommands, text }: Session): Merge[] {
  return [...CODE_REPOS, ...OTHER_REPOS]
    .flatMap(listMerged)
    .filter(({ mergedBy }) => !mergedBy?.is_bot)
    .filter((pullRequest) =>
      mergeCommands.some(
        (command) =>
          isDuring(command, pullRequest) &&
          isMergedBy(command, pullRequest, text),
      ),
    )
    .map(({ url, mergedAt }) => ({ url, mergedAt: Date.parse(mergedAt) }))
    .toSorted((one, other) => one.mergedAt - other.mergedAt);
}

function listCommentsInRepo(repo: string, since: Date): PostedComment[][] {
  const pullRequests: {
    comments: { author: { login: string }; body: string }[];
  }[] = JSON.parse(
    runGh(
      "pr",
      "list",
      "--repo",
      `${OWNER}/${repo}`,
      "--state",
      "merged",
      "--search",
      `merged:>=${since.toISOString().slice(0, "YYYY-MM-DD".length)}`,
      "--limit",
      String(MOST_COMMENTED_PULL_REQUESTS),
      "--json",
      "comments",
    ),
  );
  if (pullRequests.length >= MOST_COMMENTED_PULL_REQUESTS) {
    throw new Error(
      `${repo} has ${MOST_COMMENTED_PULL_REQUESTS} or more merged pull requests since ${since.toISOString()}, and GitHub's search returns no more. Cover fewer days.`,
    );
  }
  return pullRequests.map(({ comments }) =>
    comments.map(({ author, body }) => ({ author: author.login, body })),
  );
}

/** The comments on each pull request merged in a code repo since that day. */
export function listCommentsOfMerged(since: Date): PostedComment[][] {
  return CODE_REPOS.flatMap((repo) => listCommentsInRepo(repo, since));
}

export function isInCodeRepo({ url }: Merge): boolean {
  return CODE_REPOS.some((repo) => url.includes(`/${OWNER}/${repo}/pull/`));
}

export function postComment({ url }: Merge, body: string): void {
  runGh("pr", "comment", url, "--body", body);
}
