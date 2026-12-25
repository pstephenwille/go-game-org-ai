import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { findPinnedVersions, pinVersions } from "./package-versions.ts";
import type { CheckResult, Repo, SharedPackage, Upgrade } from "./repo.ts";

const PACKAGE_FILE = "package.json";
const LOCK_FILE = "pnpm-lock.yaml";
const UPGRADE_BRANCH = "upgrade-shared-packages";
const CHECK_WORKFLOW = "check.yml";
const ISSUE_TITLE = "The newest shared packages break this repo";
const SECONDS_BETWEEN_LOOKUPS = 3;
const MOST_LOOKUPS = 30;

export interface GitHubRepoSettings {
  owner: string;
  mainBranch: string;
  releaseWorkflow: string;
}

function run(command: string, ...commandArguments: string[]): string {
  try {
    return execFileSync(command, commandArguments, {
      encoding: "utf8",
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

export class GitHubRepo implements Repo {
  readonly #settings: GitHubRepoSettings;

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

    const summary = upgrades.map(({ name, to }) => `${name} ${to}`).join(", ");
    run("git", "switch", "--force-create", UPGRADE_BRANCH);
    run(
      "git",
      "commit",
      "--message",
      `Upgrade to ${summary}`,
      PACKAGE_FILE,
      LOCK_FILE,
    );
    run("git", "push", "--force", "origin", UPGRADE_BRANCH);
  }

  /** A push made with GitHub's own token starts no workflows, so this starts the checks itself. */
  runChecks(): CheckResult {
    run("gh", "workflow", "run", CHECK_WORKFLOW, "--ref", UPGRADE_BRANCH);
    const runId = this.#findCheckRun();
    run("gh", "run", "watch", runId, "--interval", "10");
    const { conclusion, url } = JSON.parse(
      run("gh", "run", "view", runId, "--json", "conclusion,url"),
    );
    return { passed: conclusion === "success", url };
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

  hasOpenIssue(): boolean {
    return this.#findIssue() !== undefined;
  }

  openIssue(body: string) {
    run(
      "gh",
      "issue",
      "create",
      "--title",
      ISSUE_TITLE,
      "--body",
      body,
      "--assignee",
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
