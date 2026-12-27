export interface SharedPackage {
  name: string;
  installed: string;
  newest: string;
}

export interface Upgrade {
  name: string;
  from: string;
  to: string;
}

export interface CheckResult {
  passed: boolean;
  url: string;
}

export interface ChangedFile {
  path: string;
  status: "added" | "modified" | "deleted";
}

export interface RepairChanges {
  files: ChangedFile[];
  addedLines: string[];
  /** Files with text that no check in CI judges. */
  filesCoveredElsewhere: string[];
  packageFileBefore: string;
  packageFileAfter: string;
}

/** The repo being upgraded, and what the upgrade does to it on GitHub. */
export interface Repo {
  findSharedPackages(): SharedPackage[];
  putOnBranch(upgrades: Upgrade[]): void;
  runChecks(): CheckResult;
  mergeBranch(): void;
  startRelease(): void;
  /** Does nothing in a repo without a mutation score. */
  startScoreRun(): void;
  hasOpenIssue(): boolean;
  issueMentions(text: string): boolean;
  openIssue(body: string): void;
  commentOnIssue(body: string): void;
  assignIssueToOwner(): void;
  closeIssue(): void;
  /** Installs what the checks need, and returns where the failed checks' log is. */
  prepareForRepair(): string;
  commitRepair(): RepairChanges;
  /** Pushes the repair and asks to merge it. */
  openPullRequest(body: string): void;
  mergePullRequest(): void;
  closePullRequest(): void;
  commentOnPullRequest(body: string): void;
  notifyOwnerOnPullRequest(body: string): void;
}
