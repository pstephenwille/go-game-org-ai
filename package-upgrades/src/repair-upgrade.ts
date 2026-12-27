import type { AgentReport } from "./agent-report.ts";
import { listUpgrades, quoteError } from "./describe-failure.ts";
import { findBrokenRules, findChangedTests } from "./repair-rules.ts";
import type { Repo, Upgrade } from "./repo.ts";

export interface RepairRequest {
  upgrades: Upgrade[];
  failedChecksLog: string;
}

export interface RepairAgent {
  repair(request: RepairRequest): AgentReport;
}

export interface RepairOutcome {
  reasonNotMerged?: string;
  /** What the owner should hear about once the repair is merged. */
  changedTests?: string;
  /** The agent's report of the repair that was merged. */
  mergedRepair?: AgentReport;
}

/** Hidden in the issue, so that starting the same upgrade again doesn't pay for a second try. */
export function markRepairTried(upgrades: Upgrade[]): string {
  const versions = upgrades.map(({ name, to }) => `${name}@${to}`).join(" ");
  return `<!-- repair tried: ${versions} -->`;
}

function describeCost({ costInDollars }: AgentReport): string {
  if (costInDollars === undefined) return "The run's cost is unknown.";
  return `The agent's run cost about $${costInDollars.toFixed(2)}.`;
}

function describeChangedTests(tests: string[], report: AgentReport): string {
  const testList = tests.map((path) => `- \`${path}\``).join("\n");
  return `The repair changed existing tests:\n\n${testList}\n\n${report.testChanges}`;
}

function describeRepair(
  upgrades: Upgrade[],
  report: AgentReport,
  changedTests: string[],
): string {
  return [
    "The newest shared packages broke this repo, and an AI agent repaired it.",
    listUpgrades(upgrades),
    report.summary,
    changedTests.length > 0
      ? describeChangedTests(changedTests, report)
      : "No existing test changed.",
  ].join("\n\n");
}

function findReasonRepairNotMerged(
  repo: Repo,
  report: AgentReport,
  pullRequest: string,
): string | undefined {
  repo.openPullRequest(pullRequest);
  try {
    const checks = repo.runChecks();
    if (checks.passed) {
      repo.mergePullRequest();
      return;
    }
    repo.closePullRequest();
    return `The agent tried a repair, but the checks failed with it: ${checks.url}\n\n${report.summary}\n\n${describeCost(report)}`;
  } catch (error) {
    repo.closePullRequest();
    throw error;
  }
}

function tryRepair(
  repo: Repo,
  agent: RepairAgent,
  upgrades: Upgrade[],
): RepairOutcome {
  const report = agent.repair({
    upgrades,
    failedChecksLog: repo.prepareForRepair(),
  });
  if (!report.repaired) {
    return {
      reasonNotMerged: `The agent could not repair it. ${report.summary}\n\n${describeCost(report)}`,
    };
  }

  const changes = repo.commitRepair();
  const brokenRules = findBrokenRules(upgrades, changes);
  if (brokenRules.length > 0) {
    return {
      reasonNotMerged: `The agent's repair was not used, because it is not allowed to do this:\n\n${brokenRules.join("\n")}\n\n${report.summary}\n\n${describeCost(report)}`,
    };
  }

  const changedTests = findChangedTests(changes.files);
  const reasonNotMerged = findReasonRepairNotMerged(
    repo,
    report,
    describeRepair(upgrades, report, changedTests),
  );
  if (reasonNotMerged) return { reasonNotMerged };
  return {
    mergedRepair: report,
    changedTests:
      changedTests.length > 0
        ? describeChangedTests(changedTests, report)
        : undefined,
  };
}

export function repairUpgrade(
  repo: Repo,
  agent: RepairAgent,
  upgrades: Upgrade[],
): RepairOutcome {
  try {
    return tryRepair(repo, agent, upgrades);
  } catch (error) {
    return {
      reasonNotMerged: `The agent's repair could not be merged:${quoteError(error)}`,
    };
  }
}
