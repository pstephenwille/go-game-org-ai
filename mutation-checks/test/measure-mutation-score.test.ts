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

describe("The mutation score of a repo whose tests run in a browser", () => {
  const settings = {
    "mutation-testing.json": '{ "testsRunInBrowser": true }',
  };
  const onGitHub = { GITHUB_ACTIONS: "true" };

  test("says that it is approximate, because it comes from a sample", () => {
    const repo = repoWithTwoTestedFiles();
    repo.write(settings);

    const { passes, output } = repo.measureMutationScore(onGitHub);

    assert.equal(passes, true, output);
    assert.match(output, /in a sample/);
    assert.equal(repo.readMutationScore().message, "about 100%");
  });

  test("tries no more than 300 mutants", () => {
    const repo = repoWithTwoTestedFiles();
    const manyNumbers = Array.from(
      Array(400).keys(),
      (index) => `export const isOver${index} = true;`,
    ).join("\n");
    repo.write({ ...settings, "src/numbers.ts": manyNumbers });

    const { passes, output } = repo.measureMutationScore(onGitHub);

    assert.equal(passes, true, output);
    assert.match(output, /of 300 mutants in a sample/);
  });

  test("is refused on a developer's computer, where it could touch uncommitted work", () => {
    const repo = repoWithTwoTestedFiles();
    repo.write(settings);

    const { passes, output } = repo.measureMutationScore({
      GITHUB_ACTIONS: "",
    });

    assert.equal(passes, false, output);
    assert.match(output, /only on GitHub/);
    assert.equal(repo.hasMutationScore(), false);
  });
});
