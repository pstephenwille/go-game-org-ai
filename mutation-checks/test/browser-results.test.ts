import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { combineParts, type PartResults } from "../src/combine-parts.ts";
import { creditEveryTest } from "../src/earlier-results.ts";
import {
  findChangedPackages,
  forgetResultsOfImporters,
} from "../src/package-changes.ts";
import type { StrykerReport } from "../src/stryker-report.ts";

const LOCATION = { start: { line: 1, column: 1 }, end: { line: 1, column: 2 } };

function partOf(
  number: number,
  mutantId: string,
  testIds: { opens: string; closes: string },
): PartResults {
  return {
    part: { number, count: 2 },
    mutantCount: 2,
    report: {
      files: {
        "src/shop.ts": {
          source: "shop",
          mutants: [
            {
              id: mutantId,
              status: "Killed",
              location: LOCATION,
              coveredBy: [testIds.opens, testIds.closes],
              killedBy: [testIds.closes],
            },
          ],
        },
      },
      testFiles: {
        "test/shop.test.ts": {
          tests: [
            { id: testIds.opens, name: "opens" },
            { id: testIds.closes, name: "closes" },
          ],
        },
      },
    },
  };
}

const firstPart = partOf(1, "10", { opens: "0", closes: "1" });
const secondPart = partOf(2, "11", { opens: "1", closes: "0" });

describe("The results of a repo's mutants, combined from the machines that shared them", () => {
  test("hold the mutants of every part", () => {
    const { files } = combineParts([secondPart, firstPart]);

    assert.deepEqual(
      files["src/shop.ts"].mutants.map(({ id }) => id),
      ["10", "11"],
    );
  });

  test("name the same tests, although each machine numbered them differently", () => {
    const { files } = combineParts([firstPart, secondPart]);

    for (const mutant of files["src/shop.ts"].mutants) {
      assert.deepEqual(mutant.coveredBy, ["0", "1"]);
      assert.deepEqual(mutant.killedBy, ["1"]);
    }
  });

  test("are refused when a part is missing", () => {
    assert.throws(() => combineParts([firstPart]), /part 2 of 2/);
  });

  test("are refused when the parts don't add up to all the mutants", () => {
    const tooFew = { ...secondPart, mutantCount: 3 };

    assert.throws(() => combineParts([firstPart, tooFew]), /2 of 3/);
  });

  test("are refused when the parts tested different source", () => {
    const otherSource: PartResults = structuredClone(secondPart);
    otherSource.report.files["src/shop.ts"].source = "other shop";

    assert.throws(
      () => combineParts([firstPart, otherSource]),
      /src\/shop\.ts/,
    );
  });
});

describe("The packages that changed since the last score", () => {
  test("are those with another version and those that are new", () => {
    assert.deepEqual(
      findChangedPackages(
        { react: "19.0.0", engine: "0.6.0" },
        { react: "19.0.0", engine: "0.7.0", router: "1.0.0" },
      ),
      ["engine", "router"],
    );
  });
});

describe("After a package upgrade, the earlier results", () => {
  function resultsOf(source: string): StrykerReport {
    const mutants = [{ id: "1", status: "Killed", location: LOCATION }];
    return { files: { "src/shop.ts": { source, mutants } } };
  }

  function countKept(source: string): number {
    const results = resultsOf(source);
    forgetResultsOfImporters(results, ["@org/engine"]);
    return results.files["src/shop.ts"].mutants.length;
  }

  test("are forgotten for a file that imports the package", () => {
    assert.equal(countKept('import { play } from "@org/engine";'), 0);
  });

  test("are forgotten for a file that imports part of the package", () => {
    assert.equal(countKept("import rules from '@org/engine/rules';"), 0);
  });

  test("are kept for a file that doesn't import it", () => {
    assert.equal(countKept('import { useState } from "react";'), 1);
  });

  test("are kept for a file that imports a package whose name only starts the same", () => {
    assert.equal(countKept('import { play } from "@org/engine-tools";'), 1);
  });
});

describe("An earlier result, when a page loads further than last time and a test reaches more code", () => {
  function creditedMutant(status: string, killedBy: string[]) {
    const mutant = {
      id: "1",
      status,
      location: LOCATION,
      coveredBy: ["0"],
      killedBy,
    };
    const results: StrykerReport = {
      files: { "src/shop.ts": { source: "shop", mutants: [mutant] } },
      testFiles: {
        "test/shop.test.ts": {
          tests: [
            { id: "0", name: "opens" },
            { id: "1", name: "closes" },
          ],
        },
      },
    };
    creditEveryTest(results);
    return results.files["src/shop.ts"].mutants[0];
  }

  test("stands for a missed mutant, because every test that existed then counts as having run", () => {
    assert.deepEqual(creditedMutant("Survived", []).coveredBy, ["0", "1"]);
  });

  test("stands for a mutant that crashed the tests, although no single test caught it", () => {
    assert.deepEqual(creditedMutant("Killed", []).killedBy, ["0", "1"]);
  });

  test("still depends on the test that caught the mutant, when one did", () => {
    assert.deepEqual(creditedMutant("Killed", ["1"]).killedBy, ["1"]);
  });
});
