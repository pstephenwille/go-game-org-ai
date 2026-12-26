import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { describeAllowed } from "../src/describe-result.ts";

describe("What the check says when it passes", () => {
  test("is that the tests catch every mutant, when none survived", () => {
    assert.equal(
      describeAllowed([]),
      "The tests catch every mutant of the lines this branch changed.",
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
      describeAllowed([
        { ...survivor, isUnfinished: true },
        { ...survivor, isUnfinished: true },
        { ...survivor, isUnfinished: false },
      ]),
      "The tests miss 3 mutants of the lines this branch changed, which are allowed: 2 in unfinished code with a ticket, and 1 by an exception.",
    );
  });
});
