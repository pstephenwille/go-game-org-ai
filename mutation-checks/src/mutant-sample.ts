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

function takeTurns<Item>(lists: Item[][]): Item[] {
  const longest = Math.max(0, ...lists.map(({ length }) => length));
  return Array.from(Array(longest).keys()).flatMap((turn) =>
    lists.flatMap((list) => list.slice(turn, turn + 1)),
  );
}

/** Uses no chance, so that running the check again tries the same mutants. */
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
  return takeTurns(
    mutantsByFile.map((mutantsOfFile, file) =>
      pickEvenly(mutantsOfFile, shares[file]),
    ),
  ).map(({ id }) => id);
}

/** Changes the list itself, because Stryker tries mutants in the order of its own list. */
export function putSampleFirst(
  plans: { mutant: { id: string } }[],
  sample: string[],
): void {
  const placeInSample = new Map(sample.map((id, place) => [id, place]));
  const placeOf = ({ mutant }: { mutant: { id: string } }) =>
    placeInSample.get(mutant.id) ?? sample.length;
  plans.sort((first, second) => placeOf(first) - placeOf(second));
}

export function mayTry(
  mutantId: string,
  { mutantIds, endsAt }: Sample,
  now: number,
): boolean {
  return now < endsAt && mutantIds.includes(mutantId);
}
