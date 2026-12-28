export type CheckOutcome = "survivors" | "passed";

export interface MutationCheck {
  /** When the agent saw the outcome. */
  at: number;
  outcome: CheckOutcome;
}

/** What check-changed-mutants prints. An agent often reads only the start or the end of it. */
const SURVIVORS = [
  /No test fails when these changes are made to the lines this branch changed:/g,
  /The tests ran out of time when these changes were made to the lines this branch changed/g,
  /Add a test that fails for each one\. Take what it expects from the spec/g,
];
/**
 * An agent may filter the failed job's log down to the survivors. The log of a mutation score lists
 * them the same way, and never names this job.
 */
const JOB_NAME = "changed-mutants";
const LISTED_SURVIVOR = /- [^\s:]+\.\w+:\d+: (?:replace|delete) /g;
const PASSED = [
  /The tests catch every mutant (?:that was tried )?of the lines this branch changed/g,
  /mutants of the lines this branch changed, which are allowed:/g,
  /No source changed since /g,
  /\bchanged-mutants\b(?:\W|conclusion|state|bucket)+(?:pass|success)\b/gi,
];
const SOURCE_CODE_OF_THE_CHECK = "${";

function findLastIndex(text: string, patterns: RegExp[]): number {
  return Math.max(
    -1,
    ...patterns.flatMap((pattern) =>
      [...text.matchAll(pattern)].map(({ index }) => index),
    ),
  );
}

export function readCheckOutcome(output: string): CheckOutcome | undefined {
  if (output.includes(SOURCE_CODE_OF_THE_CHECK)) return undefined;
  const lastSurvivors = findLastIndex(
    output,
    output.includes(JOB_NAME) ? [...SURVIVORS, LISTED_SURVIVOR] : SURVIVORS,
  );
  const lastPass = findLastIndex(output, PASSED);
  if (lastSurvivors === lastPass) return undefined;
  return lastSurvivors > lastPass ? "survivors" : "passed";
}

/** A merge ends the fixing too, because an agent doesn't always look at the check that passed. */
export function isFixingMutants(
  at: number,
  checks: MutationCheck[],
  mergeTimes: number[],
): boolean {
  const lastCheck = checks.findLast((check) => check.at < at);
  if (lastCheck?.outcome !== "survivors") return false;
  return !mergeTimes.some(
    (mergedAt) => lastCheck.at <= mergedAt && mergedAt < at,
  );
}
