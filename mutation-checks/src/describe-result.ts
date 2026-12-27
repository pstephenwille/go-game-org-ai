import type { MutationScore } from "./mutation-score.ts";
import { SETTINGS_FILE } from "./settings.ts";
import type { TestedMutants } from "./stryker-report.ts";
import type { Survivor } from "./survivor.ts";

export function describeTried({
  mutantCount,
  triedCount,
}: Pick<TestedMutants, "mutantCount" | "triedCount">): string {
  const mutants = `${mutantCount} mutants of the TypeScript lines this branch changed`;
  if (triedCount === mutantCount) return `Stryker tried all ${mutants}.`;
  if (triedCount === 0) {
    throw new Error(`There was no time to try any of the ${mutants}.`);
  }
  return `Stryker tried ${triedCount} of the ${mutants}. The tests may miss some of the others.`;
}

export function describeAllowed(
  survivors: Survivor[],
  coveredElsewhere: Survivor[],
): string {
  const survivorCount = survivors.length + coveredElsewhere.length;
  if (survivorCount === 0) {
    return "The tests catch every mutant that was tried of the lines this branch changed.";
  }
  const unfinishedCount = survivors.filter(
    ({ isUnfinished }) => isUnfinished,
  ).length;
  const exceptionCount = survivors.length - unfinishedCount;
  return `The tests miss ${survivorCount} mutants of the lines this branch changed, which are allowed: ${unfinishedCount} in unfinished code with a ticket, ${exceptionCount} by an exception, and ${coveredElsewhere.length} in text covered elsewhere.`;
}

function shortenToFirstLine(code: string): string {
  const [firstLine, ...otherLines] = code.split("\n");
  return otherLines.length === 0
    ? firstLine
    : `${firstLine}… (${otherLines.length + 1} lines)`;
}

function listSurvivors(survivors: Survivor[]): string {
  return survivors
    .map(
      ({ file, lineNumber, line, mutation }) =>
        `- ${file}:${lineNumber}: ${mutation}\n    ${shortenToFirstLine(line)}`,
    )
    .join("\n");
}

export function describeLeftOut(unclear: string[]): string {
  return `Left out of the score, because their results are unclear:\n${unclear.join("\n")}`;
}

export function describeScore(
  { caughtCount, mutantCount, isEstimate = false }: MutationScore,
  missed: Survivor[],
): string {
  const where = isEstimate ? " in a sample" : "";
  const score = `The tests catch ${caughtCount} of ${mutantCount} mutants${where}.`;
  return missed.length === 0
    ? score
    : `${score} They miss:\n${listSurvivors(missed)}`;
}

function describeMissed(survivors: Survivor[]): string {
  return `No test fails when these changes are made to the lines this branch changed:\n${listSurvivors(survivors)}\n\nAdd a test that fails for each one. Take what it expects from the spec or glossary, not from what the code does now. If a change makes no difference to what the code does, add an exception to ${SETTINGS_FILE}, with its file, line, mutation and reason. If several lines are listed for a change, its line is all of them, separated by \\n. If the code is unfinished, put a block comment above its function with "Unfinished: " and the full URL of its open issue.`;
}

function describeTimedOut(survivors: Survivor[]): string {
  return `The tests ran out of time when these changes were made to the lines this branch changed, which doesn't show that they catch them:\n${listSurvivors(survivors)}\n\nRun the check again, in case the tests were only slow. If a change always makes the code hang, add an exception to ${SETTINGS_FILE} that says so.`;
}

export function describeUnexplained(survivors: Survivor[]): string {
  const timedOut = survivors.filter((survivor) => survivor.testsRanOutOfTime);
  const missed = survivors.filter((survivor) => !survivor.testsRanOutOfTime);
  return [
    ...(missed.length > 0 ? [describeMissed(missed)] : []),
    ...(timedOut.length > 0 ? [describeTimedOut(timedOut)] : []),
  ].join("\n\n");
}
