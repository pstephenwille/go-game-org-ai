import { describeFailure, quoteError } from "./describe-failure.ts";
import {
  markRepairTried,
  type RepairAgent,
  repairUpgrade,
} from "./repair-upgrade.ts";
import type { Repo, Upgrade } from "./repo.ts";

export type Outcome = "up-to-date" | "upgraded" | "repaired" | "failed";

interface Failure {
  reason: string;
  isInTheCode: boolean;
}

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

/** Returns why the upgrade did not reach the main branch, or nothing if it did. */
function findFailure(repo: Repo, upgrades: Upgrade[]): Failure | undefined {
  try {
    repo.putOnBranch(upgrades);
  } catch (error) {
    return {
      reason: `Installing them failed:${quoteError(error)}`,
      isInTheCode: false,
    };
  }

  const checks = repo.runChecks();
  if (!checks.passed) {
    return { reason: `The checks failed: ${checks.url}`, isInTheCode: true };
  }

  try {
    repo.mergeBranch();
  } catch (error) {
    return {
      reason: `The checks passed, but merging failed:${quoteError(error)}`,
      isInTheCode: false,
    };
  }
}

function report(repo: Repo, failure: string) {
  if (repo.hasOpenIssue()) repo.commentOnIssue(failure);
  else repo.openIssue(failure);
}

/** The upgrade is already merged and released, so a missing score is no reason to fail it. */
function tryToStartScoreRun(repo: Repo) {
  try {
    repo.startScoreRun();
  } catch (error) {
    console.error(
      `The mutation score is out of date, because its run did not start:${quoteError(error)}`,
    );
  }
}

/** GitHub doesn't close a pull request's issue when a workflow's token merges it. */
function finishUpgrade(repo: Repo) {
  repo.startRelease();
  if (repo.hasOpenIssue()) repo.closeIssue();
  tryToStartScoreRun(repo);
}

function reportAndRepair(
  repo: Repo,
  agent: RepairAgent,
  upgrades: Upgrade[],
  reason: string,
): Outcome {
  report(
    repo,
    `${describeFailure(upgrades, reason)}\n\nAn AI agent is trying to repair it.\n\n${markRepairTried(upgrades)}`,
  );
  const { reasonNotMerged, changedTests } = repairUpgrade(
    repo,
    agent,
    upgrades,
  );
  if (reasonNotMerged) {
    repo.commentOnIssue(reasonNotMerged);
    repo.assignIssueToOwner();
    return "failed";
  }
  finishUpgrade(repo);
  if (changedTests) repo.notifyOwnerOnPullRequest(changedTests);
  return "repaired";
}

export function upgradeSharedPackages(
  repo: Repo,
  repairAgent?: RepairAgent,
): Outcome {
  const upgrades = findUpgrades(repo);
  if (upgrades.length === 0) return "up-to-date";

  const failure = findFailure(repo, upgrades);
  if (!failure) {
    finishUpgrade(repo);
    return "upgraded";
  }

  const mayRepair =
    failure.isInTheCode && !repo.issueMentions(markRepairTried(upgrades));
  if (repairAgent && mayRepair) {
    return reportAndRepair(repo, repairAgent, upgrades, failure.reason);
  }

  report(repo, describeFailure(upgrades, failure.reason));
  repo.assignIssueToOwner();
  return "failed";
}
