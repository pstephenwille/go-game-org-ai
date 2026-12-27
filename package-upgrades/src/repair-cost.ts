import { describeReportedCost } from "../../agent-costs/src/describe-cost.ts";
import { isFixingMutants } from "../../agent-costs/src/mutation-fixes.ts";
import { readSession } from "../../agent-costs/src/session.ts";
import type { AgentReport } from "./agent-report.ts";

export function describeRepairCost({
  costInDollars,
  transcript,
}: AgentReport): string {
  if (costInDollars === undefined) {
    throw new Error("Claude Code did not report what the run cost.");
  }
  if (!transcript) throw new Error("The run left no transcript.");
  const { responses, mutationChecks } = readSession(transcript);
  const calls = responses.flatMap((response) => response.calls);
  const mutationFixes = calls.filter(({ at }) =>
    isFixingMutants(at, mutationChecks, []),
  );
  return describeReportedCost(costInDollars, calls, mutationFixes);
}
