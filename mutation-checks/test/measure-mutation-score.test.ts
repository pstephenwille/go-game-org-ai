import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { SampleRepo } from "./sample-repo.ts";

const comparison = `export function isDiscounted(total: number): boolean {
  return total > 100;
}
`;
const parity = `export function isOdd(count: number): boolean {
  return count % 2 === 1;
}
`;
const comparisonTest = `import { expect, test } from "vitest";
import { isDiscounted } from "../src/discount.ts";

test("only a total over 100 is discounted", () => {
  expect(isDiscounted(101)).toBe(true);
  expect(isDiscounted(100)).toBe(false);
});
`;
const parityTest = `import { expect, test } from "vitest";
import { isOdd } from "../src/parity.ts";

test("three is odd and two is even", () => {
  expect(isOdd(3)).toBe(true);
  expect(isOdd(2)).toBe(false);
});
`;

function repoWithTwoTestedFiles(): SampleRepo {
  return new SampleRepo({
    "src/discount.ts": comparison,
    "src/parity.ts": parity,
    "test/discount.test.ts": comparisonTest,
    "test/parity.test.ts": parityTest,
  });
}

describe("Measuring the mutation score of a TypeScript repo", () => {
  test("tries the mutants of all its source, whether or not a branch changed it", () => {
    const repo = repoWithTwoTestedFiles();

    const { passes, output } = repo.measureMutationScore();

    assert.equal(passes, true, output);
    assert.match(output, /The tests catch (\d+) of \1 mutants/);
    assert.equal(repo.readMutationScore().message, "100%");
  });

  test("succeeds with a lower score when the tests miss a mutant, and names it", () => {
    const repo = repoWithTwoTestedFiles();
    repo.write({
      "test/discount.test.ts": comparisonTest.replace(
        "  expect(isDiscounted(100)).toBe(false);\n",
        "",
      ),
    });

    const { passes, output } = repo.measureMutationScore();

    assert.equal(passes, true, output);
    assert.match(
      output,
      /discount\.ts:2: replace total > 100 with total >= 100/,
    );
    assert.notEqual(repo.readMutationScore().message, "100%");
  });

  test("fails and writes no score when the tests fail without any mutant", () => {
    const repo = repoWithTwoTestedFiles();
    repo.write({ "src/parity.ts": parity.replace("=== 1", "=== 0") });

    const { passes, output } = repo.measureMutationScore();

    assert.equal(passes, false, output);
    assert.equal(repo.hasMutationScore(), false);
  });

  test("refuses code that hides itself from mutation testing", () => {
    const repo = repoWithTwoTestedFiles();
    repo.write({ "src/parity.ts": `// Stryker disable all\n${parity}` });

    const { passes, output } = repo.measureMutationScore();

    assert.equal(passes, false, output);
    assert.match(output, /src\/parity\.ts:1/);
  });
});

describe("Measuring the mutation score again after a merge", () => {
  test("reuses every result when nothing changed, for the same score", () => {
    const repo = repoWithTwoTestedFiles();
    repo.measureMutationScore();
    const firstScore = repo.readMutationScore();

    const { output } = repo.measureMutationScore();

    assert.match(output, /(\d+) of \1 mutant result\(s\) are reused/);
    assert.deepEqual(repo.readMutationScore(), firstScore);
  });

  test("tries only the mutants whose code or tests changed", () => {
    const repo = repoWithTwoTestedFiles();
    repo.measureMutationScore();
    repo.write({ "src/discount.ts": comparison.replace("100", "99 + 1") });

    const { passes, output } = repo.measureMutationScore();

    assert.equal(passes, true, output);
    const [, reused, total] =
      output.match(/(\d+) of (\d+) mutant result\(s\) are reused/) ?? [];
    assert.ok(Number(reused) > 0 && Number(reused) < Number(total), output);
  });

  describe("after the tests missed a mutant in code that runs once, when its file loads", () => {
    function repoWithMissedConstant(): SampleRepo {
      const repo = repoWithTwoTestedFiles();
      repo.write({ "src/currency.ts": 'export const CURRENCY = "euro";\n' });
      repo.write({
        "test/currency.test.ts": `import { expect, test } from "vitest";
import { CURRENCY } from "../src/currency.ts";

test("there is a currency", () => {
  expect(CURRENCY).toBeDefined();
});
`,
      });
      const { output } = repo.measureMutationScore();
      assert.match(output, /currency\.ts:1: replace "euro" with ""/);
      return repo;
    }
    const strongTest = `import { expect, test } from "vitest";
import { CURRENCY } from "../src/currency.ts";

test("prices are in euros", () => {
  expect(CURRENCY).toBe("euro");
});
`;

    test("tries it again when a test is added", () => {
      const repo = repoWithMissedConstant();
      repo.write({ "test/prices.test.ts": strongTest });

      repo.measureMutationScore();

      assert.equal(repo.readMutationScore().message, "100%");
    });

    test("tries it again when a test is edited", () => {
      const repo = repoWithMissedConstant();
      repo.write({ "test/currency.test.ts": strongTest });

      repo.measureMutationScore();

      assert.equal(repo.readMutationScore().message, "100%");
    });

    test("reuses its result when nothing changed", () => {
      const repo = repoWithMissedConstant();

      const { output } = repo.measureMutationScore();

      assert.match(output, /(\d+) of \1 mutant result\(s\) are reused/);
    });
  });

  test("notices a test that is gone", () => {
    const repo = repoWithTwoTestedFiles();
    repo.measureMutationScore();
    repo.write({
      "test/parity.test.ts":
        'import { test } from "vitest";\ntest("nothing", () => {});\n',
    });

    repo.measureMutationScore();

    assert.notEqual(repo.readMutationScore().message, "100%");
  });
});
