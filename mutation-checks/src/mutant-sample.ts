export interface Sample {
  mutantIds: string[];
  /** In milliseconds, as Date.now() counts them. */
  endsAt: number;
}

/** One machine's share of a repo's mutants. Parts are numbered from 1. */
export interface Part {
  number: number;
  count: number;
}

export function readPart(text: string): Part {
  const [number, count] = text.split("/").map(Number);
  const exists =
    Number.isInteger(number) &&
    Number.isInteger(count) &&
    number >= 1 &&
    number <= count;
  if (!exists) {
    throw new Error(`There is no part ${text}. Name one like 1/10.`);
  }
  return { number, count };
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

/** Neighbors take about as long as each other, so dealing them out one by one makes the parts equally slow. */
export function choosePart(
  mutants: PlannedMutant[],
  { number, count }: Part,
): string[] {
  return mutants
    .filter((_mutant, index) => index % count === number - 1)
    .map(({ id }) => id);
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
