import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { SampleRepo } from "./sample-repo.ts";

const ticket = "https://github.com/org/shop/issues/210";

const untestedBefore = `export function isOdd(count: number): boolean {
  return count % 2 === 1;
}
`;
const discount = `export function isDiscounted(total: number): boolean {
  return total > 100;
}
`;
const thoroughTest = `import { expect, test } from "vitest";
import { isDiscounted } from "../src/shop.ts";

test("only a total over 100 is discounted", () => {
  expect(isDiscounted(101)).toBe(true);
  expect(isDiscounted(100)).toBe(false);
});
`;
const weakTest = thoroughTest.replace(
  "  expect(isDiscounted(100)).toBe(false);\n",
  "",
);

function repoWhoseBranchChanges(files: Record<string, string>): SampleRepo {
  const repo = new SampleRepo({
    "src/shop.ts": untestedBefore,
    "test/start.test.ts":
      'import { test } from "vitest";\ntest("starts", () => {});\n',
  });
  repo.write(files);
  return repo;
}

describe("A branch that changes TypeScript", () => {
  test("is blocked when its tests miss a mutant of a line it changed", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": untestedBefore + discount,
      "test/shop.test.ts": weakTest,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(
      output,
      /src\/shop\.ts:5: replace total > 100 with total >= 100\n {4}return total > 100;/,
    );
  });

  test("passes when its tests catch every mutant of the lines it changed, whatever they miss in older lines", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": untestedBefore + discount,
      "test/shop.test.ts": thoroughTest,
    }).checkChangedMutants();

    assert.equal(passes, true, output);
  });

  test("is blocked when no test runs the lines it changed", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": untestedBefore + discount,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /src\/shop\.ts:4: replace \{… with \{\}/);
  });

  test("passes when an exception with a reason explains the mutant its tests miss", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": untestedBefore + discount,
      "test/shop.test.ts": thoroughTest.replace(
        "isDiscounted(100)",
        "isDiscounted(99)",
      ),
      "mutation-testing.json": JSON.stringify({
        exceptions: [
          {
            file: "src/shop.ts",
            line: "return total > 100;",
            mutation: "replace total > 100 with total >= 100",
            reason: "A total is never exactly 100.",
          },
        ],
      }),
    }).checkChangedMutants();

    assert.equal(passes, true, output);
    assert.match(output, /1 by an exception/);
  });

  test("is blocked when a comment hides a line from Stryker, even with a reason", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": discount.replace(
        "  return",
        "  // Stryker disable next-line all: never exactly 100\n  return",
      ),
      "test/shop.test.ts": weakTest,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /src\/shop\.ts:2/);
  });

  test("can't hide mutants with a Stryker configuration of its own", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": untestedBefore + discount,
      "test/shop.test.ts": weakTest,
      "stryker.config.json":
        '{ "mutator": { "excludedMutations": ["EqualityOperator"] } }',
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /replace total > 100 with total >= 100/);
  });

  test("is blocked by a condition over several lines when only its last line changed", () => {
    const condition = `export function isGift(total: number, isMember: boolean): boolean {
  return (
    total > 100 &&
    total < 500
  );
}
`;
    const repo = new SampleRepo({
      "src/gift.ts": condition,
      "test/gift.test.ts": `import { expect, test } from "vitest";
import { isGift } from "../src/gift.ts";

test("a member gets a gift", () => {
  expect(isGift(200, true)).toBe(true);
});
`,
    });
    repo.write({ "src/gift.ts": condition.replace("total < 500", "isMember") });
    const { passes, output } = repo.checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /with total > 100 \|\| isMember/);
  });

  test("passes when it changes only types, which have no mutants", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/basket.ts": "export interface Basket {\n  total: number;\n}\n",
    }).checkChangedMutants();

    assert.equal(passes, true, output);
    assert.match(output, /0 mutants/);
  });

  test("passes when it changes no source", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "README.md": "A shop\n",
    }).checkChangedMutants();

    assert.equal(passes, true, output);
    assert.match(output, /No source changed since main/);
  });

  test("is checked in a file whose name has characters that are special in a pattern", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/[shop].ts": discount,
      "test/shop.test.ts": weakTest.replace("shop.ts", "[shop].ts"),
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /src\/\[shop\]\.ts:2: replace total > 100/);
  });
});

describe("Unfinished TypeScript with a ticket", () => {
  const refund = "export const isRefunded = (total: number) => total > 100;\n";

  test("may have mutants that its tests miss, in that function only", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": `/** Unfinished: ${ticket} */\n${discount}\n${refund}`,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.doesNotMatch(output, /src\/shop\.ts:[23]:/);
    assert.match(output, /src\/shop\.ts:6:/);
  });

  test("passes when it is all that the tests miss", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": `/** Unfinished: ${ticket} */\n${discount}`,
    }).checkChangedMutants();

    assert.equal(passes, true, output);
    assert.match(output, /in unfinished code with a ticket/);
  });
});

describe("A test environment that is slow or broken", () => {
  test("can't make a mutant look caught when the tests also fail without it", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": discount,
      "test/shop.test.ts": `import { appendFileSync, readFileSync } from "node:fs";
import { beforeEach } from "vitest";
${weakTest}
beforeEach(() => {
  appendFileSync("runs.txt", "run\\n");
  const runs = readFileSync("runs.txt", "utf8").trim().split("\\n").length;
  if (runs > 1) throw new Error("The database is gone");
});
`,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /The database is gone/);
  });

  test("gives a slow test more time than the repo does, so it doesn't fail by accident", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": discount,
      "vitest.config.ts": "export default { test: { testTimeout: 50 } };\n",
      "test/shop.test.ts": thoroughTest.replace(
        "() => {",
        "async () => {\n  await new Promise((resolve) => setTimeout(resolve, 200));",
      ),
    }).checkChangedMutants();

    assert.equal(passes, true, output);
  });
});
