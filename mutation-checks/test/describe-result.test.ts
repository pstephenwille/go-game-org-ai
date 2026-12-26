import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  describeAllowed,
  describeUnexplained,
} from "../src/describe-result.ts";

describe("What the check says when it passes", () => {
  test("is that the tests catch every mutant, when none survived", () => {
    assert.equal(
      describeAllowed([], []),
      "The tests catch every mutant that was tried of the lines this branch changed.",
    );
  });

  test("counts the survivors it let through, and why", () => {
    const survivor = {
      file: "src/undo.rs",
      lineNumber: 1,
      line: "fn undo() {",
      mutation: "replace undo with ()",
    };

    assert.equal(
      describeAllowed(
        [
          { ...survivor, isUnfinished: true },
          { ...survivor, isUnfinished: true },
          { ...survivor, isUnfinished: false },
        ],
        [{ ...survivor, isUnfinished: false }],
      ),
      "The tests miss 4 mutants of the lines this branch changed, which are allowed: 2 in unfinished code with a ticket, 1 by an exception, and 1 in text covered elsewhere.",
    );
  });
});

describe("What the check says when it blocks a merge", () => {
  const missed = {
    file: "src/shop.ts",
    lineNumber: 2,
    line: "return total > 100;",
    mutation: "replace total > 100 with true",
    isUnfinished: false,
  };

  test("asks for a test of each mutant that no test noticed", () => {
    const message = describeUnexplained([missed]);

    assert.match(message, /src\/shop\.ts:2: replace total > 100 with true/);
    assert.match(message, /Add a test/);
    assert.doesNotMatch(message, /ran out of time/);
  });

  test("shows only the first line of a mutant that spans several, and says how many an exception must name", () => {
    const message = describeUnexplained([
      { ...missed, line: "return (\ntotal > 100\n);" },
    ]);

    assert.match(message, /^ {4}return \(… \(3 lines\)$/m);
    assert.match(message, /its line is all of them, separated by \\n/);
  });

  test("asks to run the check again when the tests ran out of time", () => {
    const message = describeUnexplained([
      { ...missed, testsRanOutOfTime: true },
    ]);

    assert.match(message, /ran out of time[\s\S]*src\/shop\.ts:2/);
    assert.match(message, /Run the check again/);
    assert.doesNotMatch(message, /Add a test/);
  });
});
