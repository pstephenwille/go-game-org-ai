import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  readSettings,
  SETTINGS_FILE,
} from "../../mutation-checks/src/settings.ts";
import { findPinnedVersions, pinVersions } from "./package-versions.ts";
import type {
  ChangedFile,
  CheckResult,
  RepairChanges,
  Repo,
  SharedPackage,
  Upgrade,
} from "./repo.ts";
import {
  type BranchRule,
  type CheckJob,
  findPassedRequiredChecks,
} from "./required-checks.ts";

const PACKAGE_FILE = "package.json";
const LOCK_FILE = "pnpm-lock.yaml";
const UPGRADE_BRANCH = "upgrade-shared-packages";
const CHECK_WORKFLOW = "check.yml";
const SCORE_WORKFLOW = "mutation-score.yml";
const ISSUE_TITLE = "The newest shared packages break this repo";
const SECONDS_BETWEEN_LOOKUPS = 3;
const MOST_LOOKUPS = 30;
const LARGEST_OUTPUT_IN_BYTES = 100 * 1024 * 1024;
const FILE_STATUSES: Record<string, ChangedFile["status"]> = {
  A: "added",
  D: "deleted",
};

function listFilesCoveredElsewhere(): string[] {
  if (!existsSync(SETTINGS_FILE)) return [];
  const { coveredElsewhere } = readSettings(
    readFileSync(SETTINGS_FILE, "utf8"),
  );
  return coveredElsewhere.map(({ file }) => file);
}

export interface GitHubRepoSettings {
  owner: string;
  repository: string;
  mainBranch: string;
  releaseWorkflow: string;
}

function run(command: string, ...commandArguments: string[]): string {
  try {
    return execFileSync(command, commandArguments, {
      encoding: "utf8",
      maxBuffer: LARGEST_OUTPUT_IN_BYTES,
      stdio: "pipe",
    }).trim();
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: string; stderr?: string };
    throw new Error(
      `${command} ${commandArguments[0]} failed:\n${[stdout, stderr].filter(Boolean).join("\n")}`,
      { cause: error },
    );
  }
}

/** An agent may have left git hooks behind, and they would run with this workflow's access. */
function runGitWithoutHooks(...gitArguments: string[]): string {
  return run("git", "-c", "core.hooksPath=/dev/null", ...gitArguments);
}

export class GitHubRepo implements Repo {
  readonly #settings: GitHubRepoSettings;
  #lastCheckRun = "";
  #upgradeCommit = "";
  #upgradeSummary = "";

  constructor(settings: GitHubRepoSettings) {
    this.#settings = settings;
  }

  findSharedPackages(): SharedPackage[] {
    const pinned = findPinnedVersions(
      readFileSync(PACKAGE_FILE, "utf8"),
      `@${this.#settings.owner}/`,
    );
    return Object.entries(pinned).map(([name, installed]) => ({
      name,
      installed,
      newest: run("npm", "view", name, "version"),
    }));
  }

  putOnBranch(upgrades: Upgrade[]) {
    const packageFile = readFileSync(PACKAGE_FILE, "utf8");
    writeFileSync(PACKAGE_FILE, pinVersions(packageFile, upgrades));
    run("pnpm", "install", "--lockfile-only", "--no-frozen-lockfile");

    this.#upgradeSummary = upgrades
      .map(({ name, to }) => `${name} ${to}`)
      .join(", ");
    run("git", "switch", "--force-create", UPGRADE_BRANCH);
    run(
      "git",
      "commit",
      "--message",
      `Upgrade to ${this.#upgradeSummary}`,
      PACKAGE_FILE,
      LOCK_FILE,
    );
    run("git", "push", "--force", "origin", UPGRADE_BRANCH);
    this.#upgradeCommit = run("git", "rev-parse", "HEAD");
  }

  /** A push made with GitHub's own token starts no workflows, so this starts the checks itself. */
  runChecks(): CheckResult {
    run("gh", "workflow", "run", CHECK_WORKFLOW, "--ref", UPGRADE_BRANCH);
    const runId = this.#findCheckRun();
    this.#lastCheckRun = runId;
    run("gh", "run", "watch", runId, "--interval", "10");
    const {
      conclusion,
      url,
      jobs,
    }: { conclusion: string; url: string; jobs: CheckJob[] } = JSON.parse(
      run("gh", "run", "view", runId, "--json", "conclusion,url,jobs"),
    );
    const passed = conclusion === "success";
    if (passed) this.#recordRequiredChecks(jobs, url);
    return { passed, url };
  }

  /**
   * GitHub doesn't count checks started by workflow_dispatch toward the ones that a branch requires,
   * but it does count commit statuses.
   */
  #recordRequiredChecks(jobs: CheckJob[], url: string) {
    const { repository, mainBranch } = this.#settings;
    const rules: BranchRule[] = JSON.parse(
      run("gh", "api", `repos/${repository}/rules/branches/${mainBranch}`),
    );
    const commit = run("git", "rev-parse", "HEAD");
    for (const name of findPassedRequiredChecks(rules, jobs)) {
      run(
        "gh",
        "api",
        `repos/${repository}/statuses/${commit}`,
        "--raw-field",
        "state=success",
        "--raw-field",
        `context=${name}`,
        "--raw-field",
        `target_url=${url}`,
      );
    }
  }

  #findCheckRun(): string {
    const commit = run("git", "rev-parse", "HEAD");
    for (let lookup = 0; lookup < MOST_LOOKUPS; lookup += 1) {
      const [checkRun] = JSON.parse(
        run(
          "gh",
          "run",
          "list",
          "--workflow",
          CHECK_WORKFLOW,
          "--commit",
          commit,
          "--event",
          "workflow_dispatch",
          "--json",
          "databaseId",
        ),
      );
      if (checkRun) return String(checkRun.databaseId);
      run("sleep", String(SECONDS_BETWEEN_LOOKUPS));
    }
    throw new Error(`${CHECK_WORKFLOW} did not start for ${commit}`);
  }

  /** Without --force, git refuses when the main branch has moved on. */
  mergeBranch() {
    run("git", "push", "origin", `HEAD:${this.#settings.mainBranch}`);
    run("git", "push", "origin", "--delete", UPGRADE_BRANCH);
  }

  startRelease() {
    const { releaseWorkflow, mainBranch } = this.#settings;
    run("gh", "workflow", "run", releaseWorkflow, "--ref", mainBranch);
  }

  /** Otherwise it starts when a release ends, but not when GitHub's own token started that release. */
  startScoreRun() {
    if (!existsSync(join(".github/workflows", SCORE_WORKFLOW))) return;
    const { mainBranch } = this.#settings;
    run("gh", "workflow", "run", SCORE_WORKFLOW, "--ref", mainBranch);
  }

  hasOpenIssue(): boolean {
    return this.#findIssue() !== undefined;
  }

  issueMentions(text: string): boolean {
    const issue = this.#findIssue();
    if (!issue) return false;
    const { body, comments }: { body: string; comments: { body: string }[] } =
      JSON.parse(run("gh", "issue", "view", issue, "--json", "body,comments"));
    return [body, ...comments.map((comment) => comment.body)].some((post) =>
      post.includes(text),
    );
  }

  openIssue(body: string) {
    run("gh", "issue", "create", "--title", ISSUE_TITLE, "--body", body);
  }

  assignIssueToOwner() {
    run(
      "gh",
      "issue",
      "edit",
      this.#requireIssue(),
      "--add-assignee",
      this.#settings.owner,
    );
  }

  commentOnIssue(body: string) {
    run("gh", "issue", "comment", this.#requireIssue(), "--body", body);
  }

  closeIssue() {
    run(
      "gh",
      "issue",
      "close",
      this.#requireIssue(),
      "--comment",
      "An upgrade succeeded, so this repo has the newest shared packages.",
    );
  }

  prepareForRepair(): string {
    run("pnpm", "install", "--frozen-lockfile");
    const logFile = join(
      mkdtempSync(join(tmpdir(), "failed-checks-")),
      "checks.log",
    );
    writeFileSync(
      logFile,
      run("gh", "run", "view", this.#lastCheckRun, "--log-failed"),
    );
    return logFile;
  }

  /** Resets softly first, so the repair is one commit even if the agent made its own. */
  commitRepair(): RepairChanges {
    run("git", "reset", "--soft", this.#upgradeCommit);
    run("git", "add", "--all");
    runGitWithoutHooks(
      "commit",
      "--message",
      `Repair this repo after upgrading to ${this.#upgradeSummary}`,
    );
    return {
      files: this.#listRepairedFiles(),
      addedLines: this.#listAddedLines(),
      filesCoveredElsewhere: listFilesCoveredElsewhere(),
      packageFileBefore: run(
        "git",
        "show",
        `${this.#upgradeCommit}:${PACKAGE_FILE}`,
      ),
      packageFileAfter: run("git", "show", `HEAD:${PACKAGE_FILE}`),
    };
  }

  #listRepairedFiles(): ChangedFile[] {
    return run(
      "git",
      "diff",
      "--name-status",
      "--no-renames",
      this.#upgradeCommit,
      "HEAD",
    )
      .split("\n")
      .map((line) => {
        const [status, path] = line.split("\t");
        return { path, status: FILE_STATUSES[status] ?? "modified" };
      });
  }

  #listAddedLines(): string[] {
    return run("git", "diff", "--unified=0", this.#upgradeCommit, "HEAD")
      .split("\n")
      .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
      .map((line) => line.slice(1));
  }

  openPullRequest(body: string) {
    runGitWithoutHooks("push", "--force", "origin", `HEAD:${UPGRADE_BRANCH}`);
    this.#runOnPullRequests(
      "create",
      "--head",
      UPGRADE_BRANCH,
      "--base",
      this.#settings.mainBranch,
      "--title",
      `Upgrade to ${this.#upgradeSummary}, with repairs`,
      "--body",
      `${body}\n\nCloses #${this.#requireIssue()}`,
    );
  }

  mergePullRequest() {
    const commit = run("git", "rev-parse", "HEAD");
    this.#runOnPullRequests(
      "merge",
      UPGRADE_BRANCH,
      "--squash",
      "--delete-branch",
      "--match-head-commit",
      commit,
    );
  }

  closePullRequest() {
    this.#runOnPullRequests("close", UPGRADE_BRANCH);
  }

  commentOnPullRequest(body: string) {
    this.#runOnPullRequests("comment", UPGRADE_BRANCH, "--body", body);
  }

  notifyOwnerOnPullRequest(body: string) {
    this.commentOnPullRequest(`@${this.#settings.owner} ${body}`);
  }

  /** Naming the repo keeps gh from switching or deleting local branches. */
  #runOnPullRequests(...pullRequestArguments: string[]) {
    run(
      "gh",
      "pr",
      ...pullRequestArguments,
      "--repo",
      this.#settings.repository,
    );
  }

  #findIssue(): string | undefined {
    const issues: { number: number; title: string }[] = JSON.parse(
      run("gh", "issue", "list", "--limit", "200", "--json", "number,title"),
    );
    const issue = issues.find(({ title }) => title === ISSUE_TITLE);
    return issue && String(issue.number);
  }

  #requireIssue(): string {
    const issue = this.#findIssue();
    if (!issue) throw new Error(`No open issue is titled "${ISSUE_TITLE}"`);
    return issue;
  }
}
