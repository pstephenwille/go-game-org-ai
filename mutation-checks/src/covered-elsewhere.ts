import type { CoveredElsewhere } from "./settings.ts";
import type { Survivor } from "./survivor.ts";

export function isCoveredElsewhere(
  survivor: Survivor,
  coveredElsewhere: CoveredElsewhere[],
): boolean {
  return coveredElsewhere.some(
    ({ file, constant }) =>
      file === survivor.file && constant === survivor.emptiedConstant,
  );
}
