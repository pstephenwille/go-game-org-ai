import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findUnexplained } from "../src/exceptions.ts";
import {
  readScoredMutants,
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
      { mutantCount: 0, triedCount: 0, survivors: [] },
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

describe("The score of a repo whose browser tests are sometimes unreliable", () => {
  function reportStatuses(statuses: string[]) {
    const { files } = reportMutant("Killed");
    const [mutant] = files["src/shop.ts"].mutants;
    const mutants = statuses.map((status, index) => ({
      ...mutant,
      id: `${index}`,
      status,
    }));
    return { files: { "src/shop.ts": { source, mutants } } };
  }
  const caught = Array<string>(19).fill("Killed");

  test("leaves out a mutant whose result is unclear, and names it", () => {
    const { testedCode, unclear } = readScoredMutants(
      reportStatuses([...caught, "RuntimeError"]),
      comparisonChanged,
    );

    assert.deepEqual(testedCode, { mutantCount: 19, survivors: [] });
    assert.deepEqual(unclear, [survivor]);
  });

  test("is refused when more than one in twenty is unclear, because then the tests are broken", () => {
    assert.throws(
      () =>
        readScoredMutants(
          reportStatuses([...caught, "RuntimeError", "RuntimeError"]),
          comparisonChanged,
        ),
      /could not tell/,
    );
  });

  test("is refused when Stryker ignored a mutant", () => {
    assert.throws(
      () =>
        readScoredMutants(
          reportStatuses([...caught, "Ignored"]),
          comparisonChanged,
        ),
      /Ignored/,
    );
  });
});
