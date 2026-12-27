import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findUnexplained } from "../src/exceptions.ts";
import {
  readTestedMutants,
  type StrykerMutant,
} from "../src/stryker-report.ts";

const source = `export function isDiscounted(total: number): boolean {
  return total > 100;
}
`;

function reportMutant(status: string, statusReason?: string) {
  const mutant = {
    id: "1",
    status,
    statusReason,
    replacement: "total >= 100",
    location: { start: { line: 2, column: 10 }, end: { line: 2, column: 21 } },
  };
  return { files: { "src/shop.ts": { source, mutants: [mutant] } } };
}

const comparisonChanged = { "src/shop.ts": [2] };
const otherLineChanged = { "src/shop.ts": [3] };

const survivor = {
  file: "src/shop.ts",
  lineNumber: 2,
  line: "return total > 100;",
  mutation: "replace total > 100 with total >= 100",
  isUnfinished: false,
  testsRanOutOfTime: false,
  emptiedConstant: undefined,
};

describe("A mutant in Stryker's report", () => {
  test("is caught when a test failed because of it", () => {
    assert.deepEqual(
      readTestedMutants(reportMutant("Killed"), comparisonChanged),
      {
        mutantCount: 1,
        triedCount: 1,
        survivors: [],
        unclear: [],
      },
    );
  });

  for (const status of ["Survived", "NoCoverage"]) {
    test(`survived when its status is ${status}`, () => {
      assert.deepEqual(
        readTestedMutants(reportMutant(status), comparisonChanged).survivors,
        [survivor],
      );
    });
  }

  test("is not caught when the tests ran out of time, since a slow database does that too", () => {
    assert.deepEqual(
      readTestedMutants(reportMutant("Timeout"), comparisonChanged).survivors,
      [{ ...survivor, testsRanOutOfTime: true }],
    );
  });

  for (const status of ["RuntimeError", "CompileError", "Pending"]) {
    test(`stops the check when its status is ${status}, which doesn't say whether it is caught`, () => {
      assert.throws(
        () =>
          readTestedMutants(
            reportMutant(status, "no database"),
            comparisonChanged,
          ),
        /could not tell[\s\S]*src\/shop\.ts:2[\s\S]*no database/,
      );
    });
  }

  test("is left out when Stryker ignored it and no line of it changed", () => {
    assert.deepEqual(
      readTestedMutants(reportMutant("Ignored"), otherLineChanged),
      { mutantCount: 0, triedCount: 0, survivors: [], unclear: [] },
    );
  });

  test("stops the check when Stryker ignored it on a changed line, whatever reason it gives", () => {
    assert.throws(
      () =>
        readTestedMutants(
          reportMutant("Ignored", "Not on a changed line"),
          comparisonChanged,
        ),
      /src\/shop\.ts:2[\s\S]*Ignored: Not on a changed line/,
    );
  });
});

describe("A mutant whose result is unclear, when the report is for a score's sample", () => {
  const caught = { ...reportMutant("Killed").files["src/shop.ts"].mutants[0] };
  const unclear = {
    ...reportMutant("RuntimeError", "The tests fail without the mutant too")
      .files["src/shop.ts"].mutants[0],
    id: "unclear",
  };
  const reportOf = (mutants: StrykerMutant[]) => ({
    files: { "src/shop.ts": { source, mutants } },
  });
  const forEstimate = { triedIds: undefined, leavesOutUnclear: true };

  test("is left out and named, because an unreliable browser test says nothing about it", () => {
    const manyCaught = Array(19).fill(caught);

    const tested = readTestedMutants(
      reportOf([...manyCaught, unclear]),
      comparisonChanged,
      forEstimate,
    );

    assert.equal(tested.triedCount, 19);
    assert.deepEqual(tested.survivors, []);
    assert.equal(tested.unclear.length, 1);
    assert.match(
      tested.unclear[0],
      /src\/shop\.ts:2: replace total > 100.*\n.*fail without the mutant too/,
    );
  });

  test("stops the run when more than a tenth are unclear, since the rest may not be representative", () => {
    assert.throws(
      () =>
        readTestedMutants(
          reportOf([caught, unclear]),
          comparisonChanged,
          forEstimate,
        ),
      /could not tell/,
    );
  });
});

describe("An exception for a TypeScript mutant that spans several lines", () => {
  const mutant: StrykerMutant = {
    id: "1",
    status: "Survived",
    replacement: "true",
    location: { start: { line: 2, column: 3 }, end: { line: 3, column: 16 } },
  };
  const condition = `export const isGift = (total: number) =>
  total < 5 ||
    total > 100;
`;
  const exception = {
    file: "src/gift.ts",
    line: "total < 5 ||\ntotal > 100;",
    mutation: "replace total < 5 ||… with true",
    reason: "Every total is a gift this week.",
  };

  function findUnexplainedIn(source: string, line = exception.line) {
    const { survivors } = readTestedMutants(
      { files: { "src/gift.ts": { source, mutants: [mutant] } } },
      { "src/gift.ts": [3] },
    );
    return findUnexplained(survivors, [{ ...exception, line }]);
  }

  test("allows it when it names all of its lines, with or without their indentation", () => {
    assert.deepEqual(findUnexplainedIn(condition), []);
    assert.deepEqual(
      findUnexplainedIn(condition, "  total < 5 ||\n    total > 100;"),
      [],
    );
  });

  test("no longer allows it once any of its lines is edited", () => {
    assert.equal(findUnexplainedIn(condition.replace("100", "90")).length, 1);
  });

  test("doesn't allow it when it names only its first line", () => {
    assert.equal(findUnexplainedIn(condition, "total < 5 ||").length, 1);
  });
});
