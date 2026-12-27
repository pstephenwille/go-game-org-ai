import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { describeAsBadge, scoreMutants } from "../src/mutation-score.ts";
import { readSettings } from "../src/settings.ts";
import type { Survivor } from "../src/survivor.ts";

const missedComparison: Survivor = {
  file: "src/shop.ts",
  lineNumber: 2,
  line: "return total > 100;",
  mutation: "replace total > 100 with total >= 100",
  isUnfinished: false,
};
const noSettings = readSettings("{}");
const reason = "The total is never exactly 100.";

describe("A repo's mutation score", () => {
  test("is the share of its mutants that the tests catch", () => {
    const score = scoreMutants(
      { mutantCount: 4, survivors: [missedComparison] },
      noSettings,
    );

    assert.deepEqual(score, { caughtCount: 3, mutantCount: 4 });
    assert.equal(describeAsBadge(score).message, "75%");
  });

  test("leaves out a mutant that an exception explains", () => {
    const { file, line, mutation } = missedComparison;
    const exceptions = [{ file, line, mutation, reason }];

    assert.deepEqual(
      scoreMutants(
        { mutantCount: 4, survivors: [missedComparison] },
        readSettings(JSON.stringify({ exceptions })),
      ),
      { caughtCount: 3, mutantCount: 3 },
    );
  });

  test("leaves out text that another control covers", () => {
    const emptiedText = { ...missedComparison, emptiedConstant: "PROMPT" };
    const coveredElsewhere = [
      { file: "src/shop.ts", constant: "PROMPT", reason },
    ];

    assert.deepEqual(
      scoreMutants(
        { mutantCount: 4, survivors: [emptiedText] },
        readSettings(JSON.stringify({ coveredElsewhere })),
      ),
      { caughtCount: 3, mutantCount: 3 },
    );
  });

  test("counts unfinished code against it, because its tests are still missing", () => {
    const unfinished = { ...missedComparison, isUnfinished: true };

    assert.deepEqual(
      scoreMutants({ mutantCount: 4, survivors: [unfinished] }, noSettings),
      { caughtCount: 3, mutantCount: 4 },
    );
  });

  test("is 100% only when the tests catch every mutant", () => {
    assert.equal(
      describeAsBadge({ caughtCount: 999, mutantCount: 1000 }).message,
      "99%",
    );
    assert.equal(
      describeAsBadge({ caughtCount: 1000, mutantCount: 1000 }).message,
      "100%",
    );
  });

  test("doesn't exist without mutants, so that is an error", () => {
    assert.throws(
      () => scoreMutants({ mutantCount: 0, survivors: [] }, noSettings),
      /no mutants/,
    );
  });

  test("says so when it is an estimate", () => {
    const score = { caughtCount: 3, mutantCount: 4, isEstimate: true };

    assert.equal(describeAsBadge(score).message, "about 75%");
  });

  test("is written in the format that shields.io reads", () => {
    assert.deepEqual(describeAsBadge({ caughtCount: 3, mutantCount: 4 }), {
      schemaVersion: 1,
      label: "mutation score",
      message: "75%",
    });
  });
});
