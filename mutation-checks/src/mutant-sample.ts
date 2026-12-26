export interface Sample {
  mutantIds: string[];
  /** In milliseconds, as Date.now() counts them. */
  endsAt: number;
}

interface PlannedMutant {
  id: string;
  fileName: string;
}

function shareEqually(mutantCounts: number[], limit: number): number[] {
  const shares = mutantCounts.map(() => 0);
  let left = limit;
  while (left > 0 && shares.some((share, file) => share < mutantCounts[file])) {
    mutantCounts.forEach((mutantCount, file) => {
      if (left === 0 || shares[file] === mutantCount) return;
      shares[file] += 1;
      left -= 1;
    });
  }
  return shares;
}

function pickEvenly<Item>(items: Item[], count: number): Item[] {
  return Array.from(
    Array(count).keys(),
    (pick) => items[Math.floor((pick * items.length) / count)],
  );
}

/** Uses no chance, so that running the check again can't make a survivor disappear. */
export function chooseSample(
  mutants: PlannedMutant[],
  limit: number,
): string[] {
  const mutantsByFile = [
    ...Map.groupBy(mutants, ({ fileName }) => fileName).values(),
  ];
  const shares = shareEqually(
    mutantsByFile.map(({ length }) => length),
    limit,
  );
  return mutantsByFile.flatMap((mutantsOfFile, file) =>
    pickEvenly(mutantsOfFile, shares[file]).map(({ id }) => id),
  );
}

export function mayTry(
  mutantId: string,
  { mutantIds, endsAt }: Sample,
  now: number,
): boolean {
  return now < endsAt && mutantIds.includes(mutantId);
}
