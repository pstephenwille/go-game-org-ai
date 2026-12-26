import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findUnexplained } from "../src/exceptions.ts";
import type { Survivor } from "../src/survivor.ts";

const tiedGame: Survivor = {
  file: "src/score.rs",
  lineNumber: 58,
  line: "let winner = if black.total > white.total {",
  mutation: "replace > with >= in score",
  isUnfinished: false,
};
const exception = {
  file: tiedGame.file,
  line: tiedGame.line,
  mutation: tiedGame.mutation,
  reason: "Scores are never equal, because Komi is 7.5.",
};

describe("A mutant that survives the tests", () => {
  test("blocks the merge when no exception explains it", () => {
    assert.deepEqual(findUnexplained([tiedGame], []), [tiedGame]);
  });

  test("is allowed in unfinished code, whose ticket keeps track of its tests", () => {
    const unfinished = { ...tiedGame, isUnfinished: true };

    assert.deepEqual(findUnexplained([unfinished], []), []);
  });

  test("is allowed when an exception explains it", () => {
    assert.deepEqual(findUnexplained([tiedGame], [exception]), []);
  });

  test("is still allowed when other changes move its line", () => {
    const moved = { ...tiedGame, lineNumber: 71 };

    assert.deepEqual(findUnexplained([moved], [exception]), []);
  });

  test("blocks the merge again once its line is edited, because the reason may no longer hold", () => {
    const edited = { ...tiedGame, line: "let winner = if black > white {" };

    assert.deepEqual(findUnexplained([edited], [exception]), [edited]);
  });

  test("is not allowed by an exception for a different mutation of the same line", () => {
    const other = { ...tiedGame, mutation: "replace > with < in score" };

    assert.deepEqual(findUnexplained([other], [exception]), [other]);
  });
});
