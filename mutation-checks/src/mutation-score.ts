import { isCoveredElsewhere } from "./covered-elsewhere.ts";
import { isException } from "./exceptions.ts";
import type { Settings } from "./settings.ts";
import type { Survivor, TestedCode } from "./survivor.ts";

export interface MutationScore {
  caughtCount: number;
  mutantCount: number;
  /** Whether it comes from a sample of the mutants. */
  isEstimate?: boolean;
}

/** What shields.io reads to draw a badge. */
export interface Badge {
  schemaVersion: 1;
  label: string;
  message: string;
}

/** Unfinished code counts, unlike in the check of a pull request, because its tests are still missing. */
export function findCountedSurvivors(
  survivors: Survivor[],
  { exceptions, coveredElsewhere }: Settings,
): Survivor[] {
  return survivors.filter(
    (survivor) =>
      !isException(survivor, exceptions) &&
      !isCoveredElsewhere(survivor, coveredElsewhere),
  );
}

export function scoreMutants(
  { mutantCount, survivors }: TestedCode,
  settings: Settings,
): MutationScore {
  if (mutantCount === 0) {
    throw new Error("The repo has no mutants, so it has no mutation score.");
  }
  const caughtCount = mutantCount - survivors.length;
  const missedCount = findCountedSurvivors(survivors, settings).length;
  return { caughtCount, mutantCount: caughtCount + missedCount };
}

export function describeAsBadge({
  caughtCount,
  mutantCount,
  isEstimate = false,
}: MutationScore): Badge {
  const percentage = Math.floor((100 * caughtCount) / mutantCount);
  return {
    schemaVersion: 1,
    label: "mutation score",
    message: isEstimate ? `about ${percentage}%` : `${percentage}%`,
  };
}
