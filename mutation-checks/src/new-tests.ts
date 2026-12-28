import { isSameSpan, type SourceSpan } from "./source-span.ts";
import type { StrykerMutant, StrykerReport } from "./stryker-report.ts";

const MISSED = "Survived";

interface LocatedTest {
  id: string;
  name: string;
  /** Counted from 1. */
  firstLine?: number;
}

export interface CurrentTest extends LocatedTest {
  file: string;
  source: string;
}

interface MutantPlan {
  mutant: {
    file: string;
    mutatorName: string;
    replacement: string;
    /** Counted from 1. */
    location: SourceSpan;
    coveredBy?: string[];
  };
  runOptions: { testFilter?: string[] };
}

interface KnownBefore {
  earlier: StrykerReport;
  unchangedFiles: string[];
  tests: CurrentTest[];
}

/** Two versions of a test are the same test only if they have the same key. */
type TestKey = string;

/** A test's text goes on until the next test starts, because nobody reports where it ends. */
function keyTests(
  file: string,
  source: string,
  tests: LocatedTest[],
): Map<string, TestKey> {
  const lines = source.split("\n");
  const firstLines = tests
    .map(({ firstLine = 1 }) => firstLine)
    .sort((one, other) => one - other);
  return new Map(
    tests.map(({ id, name, firstLine }) => {
      const nextFirstLine = firstLines.find(
        (line) => firstLine !== undefined && line > firstLine,
      );
      const text = lines
        .slice((firstLine ?? 1) - 1, nextFirstLine && nextFirstLine - 1)
        .join("\n");
      return [id, JSON.stringify([file, name, text])];
    }),
  );
}

function keyEarlierTests({
  testFiles = {},
}: StrykerReport): Map<string, TestKey> {
  return new Map(
    Object.entries(testFiles).flatMap(([file, { source, tests }]) =>
      source === undefined
        ? []
        : [
            ...keyTests(
              file,
              source,
              tests.map(({ id, name, location }) => ({
                id,
                name,
                firstLine: location?.start.line,
              })),
            ),
          ],
    ),
  );
}

function keyCurrentTests(tests: CurrentTest[]): Map<string, TestKey> {
  return new Map(
    [...Map.groupBy(tests, ({ file }) => file)].flatMap(
      ([file, testsOfFile]) => [
        ...keyTests(file, testsOfFile[0].source, testsOfFile),
      ],
    ),
  );
}

function findMissedBefore(
  { file, mutatorName, replacement, location }: MutantPlan["mutant"],
  { earlier, unchangedFiles }: KnownBefore,
): StrykerMutant | undefined {
  if (!unchangedFiles.includes(file)) return undefined;
  return earlier.files[file]?.mutants.find(
    (mutant) =>
      mutant.status === MISSED &&
      mutant.mutatorName === mutatorName &&
      mutant.replacement === replacement &&
      isSameSpan(mutant.location, location),
  );
}

/**
 * The tests that didn't change already passed with a mutant that was missed, so
 * running them again costs most of a score run and tells nothing. Changes the
 * plans themselves, because Stryker takes no others. A plan without any new test
 * stays as it is, because Stryker takes an empty list to mean every test.
 */
export function runOnlyNewTests(plans: MutantPlan[], known: KnownBefore): void {
  const earlierKeys = keyEarlierTests(known.earlier);
  const currentKeys = keyCurrentTests(known.tests);
  for (const { mutant, runOptions } of plans) {
    const missedBefore = findMissedBefore(mutant, known);
    if (!missedBefore) continue;
    const passedKeys = new Set(
      missedBefore.coveredBy?.map((testId) => earlierKeys.get(testId)),
    );
    const newTests = (mutant.coveredBy ?? []).filter(
      (testId) =>
        currentKeys.has(testId) && !passedKeys.has(currentKeys.get(testId)),
    );
    if (newTests.length > 0) runOptions.testFilter = newTests;
  }
}
