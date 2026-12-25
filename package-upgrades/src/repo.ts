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

/** The repo being upgraded, and what the upgrade does to it on GitHub. */
export interface Repo {
  findSharedPackages(): SharedPackage[];
  putOnBranch(upgrades: Upgrade[]): void;
  runChecks(): CheckResult;
  mergeBranch(): void;
  startRelease(): void;
  hasOpenIssue(): boolean;
  openIssue(body: string): void;
  commentOnIssue(body: string): void;
  closeIssue(): void;
}
