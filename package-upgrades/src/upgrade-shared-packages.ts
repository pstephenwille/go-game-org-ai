import { describeFailure } from "./describe-failure.ts";
import type { Repo, Upgrade } from "./repo.ts";

export type Outcome = "up-to-date" | "upgraded" | "failed";

function findUpgrades(repo: Repo): Upgrade[] {
  return repo
    .findSharedPackages()
    .filter(({ installed, newest }) => installed !== newest)
    .map(({ name, installed, newest }) => ({
      name,
      from: installed,
      to: newest,
    }));
}

function quoteError(error: unknown): string {
  return `\n\n\`\`\`\n${error instanceof Error ? error.message : error}\n\`\`\``;
}

/** Returns why the upgrade did not reach the main branch, or nothing if it did. */
function findReasonNotMerged(
  repo: Repo,
  upgrades: Upgrade[],
): string | undefined {
  try {
    repo.putOnBranch(upgrades);
  } catch (error) {
    return `Installing them failed:${quoteError(error)}`;
  }

  const checks = repo.runChecks();
  if (!checks.passed) return `The checks failed: ${checks.url}`;

  try {
    repo.mergeBranch();
  } catch (error) {
    return `The checks passed, but merging failed:${quoteError(error)}`;
  }
}

function report(repo: Repo, failure: string) {
  if (repo.hasOpenIssue()) repo.commentOnIssue(failure);
  else repo.openIssue(failure);
}

export function upgradeSharedPackages(repo: Repo): Outcome {
  const upgrades = findUpgrades(repo);
  if (upgrades.length === 0) return "up-to-date";

  const reasonNotMerged = findReasonNotMerged(repo, upgrades);
  if (reasonNotMerged) {
    report(repo, describeFailure(upgrades, reasonNotMerged));
    return "failed";
  }

  repo.startRelease();
  if (repo.hasOpenIssue()) repo.closeIssue();
  return "upgraded";
}
