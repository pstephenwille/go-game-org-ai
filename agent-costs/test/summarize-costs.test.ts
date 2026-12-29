import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { describe, test } from "node:test";

const COMMAND = join(import.meta.dirname, "../src/summarize-costs-cli.ts");
const FAKE_GH = `#!/usr/bin/env node
const { readFileSync } = require("node:fs");
const listArguments = process.argv.slice(2);
const valueOf = (option) => listArguments[listArguments.indexOf(option) + 1];
const mergedSince = valueOf("--search").replace("merged:>=", "");
const pullRequests = JSON.parse(readFileSync(process.env.FAKE_PULL_REQUESTS, "utf8"));
console.log(JSON.stringify(pullRequests.filter(({ repo, mergedOn }) =>
  valueOf("--repo") === "pstephenwille/" + repo && mergedOn >= mergedSince)));
`;
const MILLISECONDS_PER_DAY = 24 * 60 * 60_000;

interface FakePullRequest {
  repo: string;
  mergedOn: string;
  comments: { author: { login: string }; body: string }[];
}

function mergedPullRequest(
  repo: string,
  daysAgo: number,
  dollars: string,
): FakePullRequest {
  const mergedAt = new Date(Date.now() - daysAgo * MILLISECONDS_PER_DAY);
  return {
    repo,
    mergedOn: mergedAt.toISOString().slice(0, 10),
    comments: [
      {
        author: { login: "pstephenwille" },
        body: `Agent cost: about ${dollars}, including $0 for mutation fixes`,
      },
    ],
  };
}

function summarizeCosts(pullRequests: FakePullRequest[]) {
  const folder = mkdtempSync(join(tmpdir(), "cost-summary-"));
  const gh = join(folder, "gh");
  writeFileSync(gh, FAKE_GH);
  chmodSync(gh, 0o755);
  const pullRequestsFile = join(folder, "pull-requests.json");
  writeFileSync(pullRequestsFile, JSON.stringify(pullRequests));
  const badgeFile = join(folder, "agent-costs.json");
  const { status, stderr } = spawnSync("node", [COMMAND, badgeFile], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${folder}${delimiter}${process.env.PATH}`,
      FAKE_PULL_REQUESTS: pullRequestsFile,
    },
  });
  return { status, stderr, badgeFile };
}

function readMessage(pullRequests: FakePullRequest[]): string {
  const { status, stderr, badgeFile } = summarizeCosts(pullRequests);
  assert.equal(status, 0, stderr);
  return JSON.parse(readFileSync(badgeFile, "utf8")).message;
}

describe("The summary of what pull requests cost", () => {
  test("combines the code repos", () => {
    const message = readMessage([
      mergedPullRequest("go-game-engine", 1, "$1.00"),
      mergedPullRequest("go-game-fe", 2, "$3.00"),
    ]);
    assert.equal(message, "$2.00, usually $1.50 to $2.50 (2 pull requests)");
  });

  test("leaves out a pull request merged more than 30 days ago", () => {
    const message = readMessage([
      mergedPullRequest("go-game-players", 29, "$1.00"),
      mergedPullRequest("go-game-players", 32, "$9.00"),
    ]);
    assert.match(message, /^\$1\.00, .*\(1 pull request\)$/);
  });

  test("fails instead of leaving some out when a repo has more than it can read", () => {
    const tooMany = Array.from({ length: 1000 }, () =>
      mergedPullRequest("go-game-fe", 1, "$1.00"),
    );
    const { status, stderr } = summarizeCosts(tooMany);
    assert.notEqual(status, 0);
    assert.match(stderr, /go-game-fe has 1000 or more/);
  });
});
