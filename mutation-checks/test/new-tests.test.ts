import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type CurrentTest, runOnlyNewTests } from "../src/new-tests.ts";
import type { StrykerReport } from "../src/stryker-report.ts";

const FILE = "src/discount.ts";
const TEST_FILE = "test/discount.test.ts";

const smallTotal = 'test("a small total", () => {\n  check(1);\n});';
const largeTotal = 'test("a large total", () => {\n  check(101);\n});';
const editedLargeTotal = largeTotal.replace("101", "100");

const limit = {
  mutatorName: "EqualityOperator",
  replacement: "total >= 100",
};

function earlierResults(status: string, coveredBy = ["0", "1"]): StrykerReport {
  return {
    files: {
      [FILE]: {
        source: "return total > 100;",
        mutants: [
          {
            id: "7",
            status,
            ...limit,
            location: {
              start: { line: 1, column: 8 },
              end: { line: 1, column: 19 },
            },
            coveredBy,
          },
        ],
      },
    },
    testFiles: {
      [TEST_FILE]: {
        source: `${smallTotal}\n${largeTotal}`,
        tests: [
          { id: "0", name: "a small total", location: { start: { line: 1 } } },
          { id: "1", name: "a large total", location: { start: { line: 4 } } },
        ],
      },
    },
  };
}

function currentTests(...sources: string[]): CurrentTest[] {
  const source = sources.join("\n");
  return sources.map((testSource) => {
    const [, name] = testSource.match(/"(.+)"/) ?? [];
    return {
      id: `now: ${name}`,
      name,
      file: TEST_FILE,
      firstLine: source.slice(0, source.indexOf(testSource)).split("\n").length,
      source,
    };
  });
}

function planMutant(tests: CurrentTest[], testFilter?: string[]) {
  return {
    mutant: {
      ...limit,
      file: FILE,
      location: { start: { line: 1, column: 8 }, end: { line: 1, column: 19 } },
      coveredBy: tests.map(({ id }) => id),
    },
    runOptions: { testFilter },
  };
}

function listTestsToRun({
  earlier = earlierResults("Survived"),
  unchangedFiles = [FILE],
  tests,
  runsOnce = false,
}: {
  earlier?: StrykerReport;
  unchangedFiles?: string[];
  tests: CurrentTest[];
  runsOnce?: boolean;
}): string[] | undefined {
  const plan = planMutant(
    tests,
    runsOnce ? undefined : tests.map(({ id }) => id),
  );
  runOnlyNewTests([plan], { earlier, unchangedFiles, tests });
  return plan.runOptions.testFilter;
}

const limitTest = 'test("the limit itself", () => {\n  check(100);\n});';

describe("A mutant that the tests missed before, in a file that didn't change", () => {
  test("runs only the test that was added", () => {
    const tests = currentTests(smallTotal, limitTest, largeTotal);

    assert.deepEqual(listTestsToRun({ tests }), ["now: the limit itself"]);
  });

  test("runs only the test that was edited", () => {
    const tests = currentTests(smallTotal, editedLargeTotal);

    assert.deepEqual(listTestsToRun({ tests }), ["now: a large total"]);
  });

  test("runs an unchanged test that didn't reach it before", () => {
    const tests = currentTests(smallTotal, largeTotal);
    const earlier = earlierResults("Survived", ["0"]);

    assert.deepEqual(listTestsToRun({ earlier, tests }), [
      "now: a large total",
    ]);
  });

  test("runs only the new test when its code runs once, although every test could catch it", () => {
    const tests = currentTests(smallTotal, largeTotal, limitTest);

    assert.deepEqual(listTestsToRun({ tests, runsOnce: true }), [
      "now: the limit itself",
    ]);
  });

  test("keeps all its tests when none is new, because an empty list would run the whole suite", () => {
    const tests = currentTests(smallTotal, largeTotal);

    assert.deepEqual(listTestsToRun({ tests }), [
      "now: a small total",
      "now: a large total",
    ]);
  });

  test("runs every test of a file whose earlier text wasn't saved", () => {
    const tests = currentTests(smallTotal, largeTotal);
    const earlier = earlierResults("Survived");
    delete earlier.testFiles?.[TEST_FILE].source;

    assert.equal(listTestsToRun({ earlier, tests })?.length, 2);
  });
});

describe("Every other mutant still runs all the tests that reach it", () => {
  const tests = currentTests(smallTotal, largeTotal, limitTest);

  test("when its file changed", () => {
    assert.equal(listTestsToRun({ unchangedFiles: [], tests })?.length, 3);
  });

  test("when a test caught it before", () => {
    const earlier = earlierResults("Killed");

    assert.equal(listTestsToRun({ earlier, tests })?.length, 3);
  });

  test("when it has no earlier result, such as after a package upgrade", () => {
    const earlier = earlierResults("Survived");
    earlier.files[FILE].mutants = [];

    assert.equal(listTestsToRun({ earlier, tests })?.length, 3);
  });
});
