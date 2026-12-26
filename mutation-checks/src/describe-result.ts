import type { Survivor } from "./survivor.ts";

export function describeAllowed(survivors: Survivor[]): string {
  if (survivors.length === 0) {
    return "The tests catch every mutant of the lines this branch changed.";
  }
  const unfinishedCount = survivors.filter(
    ({ isUnfinished }) => isUnfinished,
  ).length;
  const exceptionCount = survivors.length - unfinishedCount;
  return `The tests miss ${survivors.length} mutants of the lines this branch changed, which are allowed: ${unfinishedCount} in unfinished code with a ticket, and ${exceptionCount} by an exception.`;
}
