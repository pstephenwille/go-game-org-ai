import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  NOT_ON_A_CHANGED_LINE,
  readTestedMutants,
} from "../src/stryker-report.ts";

const source = `export function isDiscounted(total: number): boolean {
  return total > 100;
}
`;

function reportMutant(status: string, statusReason?: string) {
  const mutant = {
    status,
    statusReason,
    replacement: "total >= 100",
    location: { start: { line: 2, column: 10 }, end: { line: 2, column: 21 } },
  };
  return { files: { "src/shop.ts": { source, mutants: [mutant] } } };
}

const survivor = {
  file: "src/shop.ts",
  lineNumber: 2,
  line: "return total > 100;",
  mutation: "replace total > 100 with total >= 100",
  isUnfinished: false,
  timedOut: false,
};

describe("A mutant in Stryker's report", () => {
  test("is caught when a test failed because of it", () => {
    assert.deepEqual(readTestedMutants(reportMutant("Killed")), {
      mutantCount: 1,
      survivors: [],
    });
  });

  for (const status of ["Survived", "NoCoverage"]) {
    test(`survived when its status is ${status}`, () => {
      assert.deepEqual(readTestedMutants(reportMutant(status)).survivors, [
        survivor,
      ]);
    });
  }

  test("is not caught when the tests ran out of time, since a slow database does that too", () => {
    assert.deepEqual(readTestedMutants(reportMutant("Timeout")).survivors, [
      { ...survivor, timedOut: true },
    ]);
  });

  for (const status of ["RuntimeError", "CompileError", "Pending"]) {
    test(`stops the check when its status is ${status}, which doesn't say whether it is caught`, () => {
      assert.throws(
        () => readTestedMutants(reportMutant(status, "no database")),
        /could not tell[\s\S]*src\/shop\.ts:2[\s\S]*no database/,
      );
    });
  }

  test("is left out when it is not on a changed line", () => {
    assert.deepEqual(
      readTestedMutants(reportMutant("Ignored", NOT_ON_A_CHANGED_LINE)),
      { mutantCount: 0, survivors: [] },
    );
  });

  test("stops the check when it was ignored for any other reason", () => {
    assert.throws(
      () => readTestedMutants(reportMutant("Ignored", "Ignored by a comment")),
      /Ignored by a comment/,
    );
  });
});
