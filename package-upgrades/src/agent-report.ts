export interface AgentReport {
  repaired: boolean;
  summary: string;
  testChanges: string;
  /** Missing when the run was stopped before it could say. */
  costInDollars?: number;
  /** The file with every step of the run, missing when Claude Code left none. */
  transcript?: string;
}

/** What Claude Code is asked to return at the end of the run. */
export const REPORT_SCHEMA = {
  type: "object",
  properties: {
    repaired: {
      type: "boolean",
      description: "True only if every check passed when you last ran it",
    },
    summary: {
      type: "string",
      description:
        "What broke, why, and what you changed or tried, in a few plain sentences",
    },
    testChanges: {
      type: "string",
      description:
        "Each existing test you changed or deleted, and why. Empty if none",
    },
  },
  required: ["repaired", "summary", "testChanges"],
  additionalProperties: false,
};

const REASONS_STOPPED: Record<string, string> = {
  error_max_budget_usd: "It reached its spending limit before it finished.",
  error_during_execution: "An error stopped it before it finished.",
};

export function describeFailedRun(
  reason: string,
  costInDollars?: number,
): AgentReport {
  return { repaired: false, summary: reason, testChanges: "", costInDollars };
}

export function readAgentReport(output: string): AgentReport {
  if (!output.trim()) return describeFailedRun("It ended with no report.");

  const run = JSON.parse(output);
  const cost: number | undefined = run.total_cost_usd;
  if (run.structured_output && !run.is_error) {
    return { ...run.structured_output, costInDollars: cost };
  }
  const reason =
    REASONS_STOPPED[run.subtype] ??
    `It ended with no report: ${run.result ?? run.subtype}`;
  return describeFailedRun(reason, cost);
}
