import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { SampleRepo } from "./sample-repo.ts";

const SCORE = /The tests catch (\d+) of (\d+) mutants/;
const REUSED = /(\d+) of (\d+) mutant result\(s\) are reused/;

const discount = `export function isDiscounted(total: number): boolean {
  return total > 100;
}
`;
const discountTest = `import { expect, test } from "vitest";
import { isDiscounted } from "../src/discount.ts";

test("only a total over 100 is discounted", () => {
  expect(isDiscounted(101)).toBe(true);
  expect(isDiscounted(100)).toBe(false);
});
`;
const tree = `import { parse } from "@babel/parser";

export function countStatements(code: string): number {
  return parse(code).program.body.length + 1;
}
`;
const treeTest = `import { expect, test } from "vitest";
import { countStatements } from "../src/tree.ts";

test("one more than the statements are counted", () => {
  expect(countStatements("a; b;")).toBe(3);
});
`;

function describePackages(parserVersion: string): string {
  return JSON.stringify({
    type: "module",
    dependencies: { "@babel/parser": parserVersion },
  });
}

function repoTestedInBrowser(): SampleRepo {
  return new SampleRepo({
    "package.json": describePackages("1.0.0"),
    "mutation-testing.json": '{ "testsRunInBrowser": true }',
    "src/discount.ts": discount,
    "src/tree.ts": tree,
    "test/discount.test.ts": discountTest,
    "test/tree.test.ts": treeTest,
  });
}

function repoWithBaseline(): SampleRepo {
  const repo = repoTestedInBrowser();
  for (const part of ["1/2", "2/2"]) {
    const { passes, output } = repo.measureBrowserScore("part", part);
    assert.equal(passes, true, output);
  }
  const { passes, output } = repo.measureBrowserScore("combine");
  assert.equal(passes, true, output);
  return repo;
}

function countReused(output: string): { reused: number; total: number } {
  const [, reused, total] = output.match(REUSED) ?? [];
  return { reused: Number(reused), total: Number(total) };
}

describe("The first mutation score of a repo whose tests run in a browser", () => {
  test("combines the parts that several machines measured", () => {
    const repo = repoTestedInBrowser();
    const parts = ["1/2", "2/2"].map((part) =>
      repo.measureBrowserScore("part", part),
    );
    for (const { passes, output } of parts) assert.equal(passes, true, output);
    assert.equal(repo.hasMutationScore(), false);

    const { passes, output } = repo.measureBrowserScore("combine");

    assert.equal(passes, true, output);
    assert.match(output, SCORE);
    assert.equal(repo.readMutationScore().message, "100%");
  });

  test("is refused while a part is missing", () => {
    const repo = repoTestedInBrowser();
    repo.measureBrowserScore("part", "1/2");

    const { passes, output } = repo.measureBrowserScore("combine");

    assert.equal(passes, false, output);
    assert.match(output, /part 2 of 2/);
    assert.equal(repo.hasMutationScore(), false);
  });

  test("is refused for a part that doesn't exist", () => {
    const { passes, output } = repoTestedInBrowser().measureBrowserScore(
      "part",
      "3/2",
    );

    assert.equal(passes, false, output);
    assert.match(output, /3\/2/);
  });
});

describe("The next mutation score of a repo whose tests run in a browser", () => {
  test("reuses every result when nothing changed", () => {
    const repo = repoWithBaseline();

    const { passes, output } = repo.measureBrowserScore("changes");

    assert.equal(passes, true, output);
    const { reused, total } = countReused(output);
    assert.ok(total > 0 && reused === total, output);
    assert.equal(repo.readMutationScore().message, "100%");
  });

  test("tries only the mutants whose code changed", () => {
    const repo = repoWithBaseline();
    repo.write({ "src/discount.ts": discount.replace("100", "99 + 1") });

    const { passes, output } = repo.measureBrowserScore("changes");

    assert.equal(passes, true, output);
    const { reused, total } = countReused(output);
    assert.ok(reused > 0 && reused < total, output);
  });

  test("tries a missed mutant again when a new test reaches it", () => {
    const repo = repoTestedInBrowser();
    const weakTest = discountTest.replace(
      "  expect(isDiscounted(100)).toBe(false);\n",
      "",
    );
    repo.write({ "test/discount.test.ts": weakTest });
    for (const part of ["1/2", "2/2"]) repo.measureBrowserScore("part", part);
    repo.measureBrowserScore("combine");
    assert.notEqual(repo.readMutationScore().message, "100%");
    repo.write({
      "test/limit.test.ts": discountTest.replace("only a total", "no less"),
    });

    const { passes, output } = repo.measureBrowserScore("changes");

    assert.equal(passes, true, output);
    assert.equal(repo.readMutationScore().message, "100%");
  });

  test("tries a missed mutant of code that runs once again when a test is added, and then keeps its result", () => {
    const repo = repoTestedInBrowser();
    const currencyTest = `import { expect, test } from "vitest";
import { CURRENCY } from "../src/currency.ts";

test("there is a currency", () => {
  expect(CURRENCY).toBeDefined();
});
`;
    repo.write({
      "src/currency.ts": 'export const CURRENCY = "euro";\n',
      "test/currency.test.ts": currencyTest,
    });
    for (const part of ["1/2", "2/2"]) repo.measureBrowserScore("part", part);
    repo.measureBrowserScore("combine");
    assert.notEqual(repo.readMutationScore().message, "100%");
    repo.write({
      "test/prices.test.ts": currencyTest
        .replace("there is a currency", "prices are in euros")
        .replace("toBeDefined()", 'toBe("euro")'),
    });

    repo.measureBrowserScore("changes");
    assert.equal(repo.readMutationScore().message, "100%");

    const { reused, total } = countReused(
      repo.measureBrowserScore("changes").output,
    );
    assert.equal(reused, total);
  });

  test("tries again the mutants of the files that import an upgraded package, once", () => {
    const repo = repoWithBaseline();
    repo.write({ "package.json": describePackages("2.0.0") });

    const afterUpgrade = countReused(
      repo.measureBrowserScore("changes").output,
    );
    const afterThat = countReused(repo.measureBrowserScore("changes").output);

    assert.ok(afterUpgrade.reused > 0, "the other file keeps its results");
    assert.ok(afterUpgrade.reused < afterUpgrade.total);
    assert.equal(afterThat.reused, afterThat.total);
  });
});

describe("An old test, when a new test reaches a mutant that the old one missed", () => {
  const RUNS_WITHOUT_A_MUTANT = 1;

  function repoWithRecordedTest() {
    const runsFile = join(mkdtempSync(join(tmpdir(), "test-runs-")), "runs");
    const repo = repoTestedInBrowser();
    repo.write({
      "test/discount.test.ts": `import { appendFileSync } from "node:fs";
import { expect, test } from "vitest";
import { isDiscounted } from "../src/discount.ts";

test("a total over 100 is discounted", () => {
  appendFileSync(${JSON.stringify(runsFile)}, ".");
  expect(isDiscounted(101)).toBe(true);
});
`,
    });
    for (const part of ["1/2", "2/2"]) repo.measureBrowserScore("part", part);
    repo.measureBrowserScore("combine");
    assert.notEqual(repo.readMutationScore().message, "100%");
    repo.write({
      "test/large-total.test.ts": discountTest
        .replace("only a total over 100", "a large total")
        .replace("  expect(isDiscounted(100)).toBe(false);\n", ""),
    });
    return {
      repo,
      countRunsOfOldTest(measure: () => void): number {
        writeFileSync(runsFile, "");
        measure();
        return readFileSync(runsFile, "utf8").length;
      },
    };
  }

  test("doesn't run with the mutant again, and the next score run still reuses the result", () => {
    const { repo, countRunsOfOldTest } = repoWithRecordedTest();

    const runs = countRunsOfOldTest(() => {
      const { passes, output } = repo.measureBrowserScore("changes");
      assert.equal(passes, true, output);
      const { reused, total } = countReused(output);
      assert.ok(reused < total, "the missed mutants are tried again");
    });

    assert.equal(runs, RUNS_WITHOUT_A_MUTANT);
    const { reused, total } = countReused(
      repo.measureBrowserScore("changes").output,
    );
    assert.equal(reused, total);
  });

  test("runs with the mutant again when the code of the mutant's file changed too", () => {
    const { repo, countRunsOfOldTest } = repoWithRecordedTest();
    repo.write({
      "src/discount.ts": `${discount}export const CURRENCY = "euro";\n`,
    });

    const runs = countRunsOfOldTest(() => repo.measureBrowserScore("changes"));

    assert.ok(runs > RUNS_WITHOUT_A_MUTANT);
  });
});

describe("Measuring a mutation score with tests that run in a browser", () => {
  test("is refused outside GitHub, because it breaks the source files in place", () => {
    const { passes, output } = repoTestedInBrowser().measureBrowserScore(
      "changes",
      undefined,
      { GITHUB_ACTIONS: "false" },
    );

    assert.equal(passes, false, output);
    assert.match(output, /only on GitHub/);
  });
});
