import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  describeAllowed,
  describeUnexplained,
} from "../../mutation-checks/src/describe-result.ts";
import { readCheckOutcome } from "../src/mutation-fixes.ts";

const survivor = {
  file: "src/shop.ts",
  lineNumber: 2,
  line: "return total > 100;",
  mutation: "replace total > 100 with total >= 100",
  isUnfinished: false,
  testsRanOutOfTime: false,
};

describe("The wording that the mutation check prints today is recognized", () => {
  test("when it finds survivors", () => {
    const output = describeUnexplained([survivor]);
    assert.equal(readCheckOutcome(output), "survivors");
  });

  test("when the tests run out of time", () => {
    const output = describeUnexplained([
      { ...survivor, testsRanOutOfTime: true },
    ]);
    assert.equal(readCheckOutcome(output), "survivors");
  });

  test("when it passes without any", () => {
    assert.equal(readCheckOutcome(describeAllowed([], [])), "passed");
  });

  test("when it passes with allowed ones", () => {
    assert.equal(readCheckOutcome(describeAllowed([survivor], [])), "passed");
  });
});
