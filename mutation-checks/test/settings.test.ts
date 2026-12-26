import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readSettings } from "../src/settings.ts";

const tiedGame = {
  file: "src/score.rs",
  line: "let winner = if black.total > white.total {",
  mutation: "replace > with >= in score",
  reason: "Scores are never equal, because Komi is 7.5.",
};

describe("A repo's mutation testing settings", () => {
  test("list its exceptions, each with a reason", () => {
    assert.deepEqual(readSettings(JSON.stringify({ exceptions: [tiedGame] })), {
      exceptions: [tiedGame],
      testedByCommand: undefined,
    });
  });

  test("can name files that only another command tests", () => {
    const testedByCommand = {
      files: ["src/bindings.rs"],
      command: "pnpm test",
    };

    assert.deepEqual(readSettings(JSON.stringify({ testedByCommand })), {
      exceptions: [],
      testedByCommand,
    });
  });

  for (const field of ["file", "line", "mutation", "reason"]) {
    test(`are refused when an exception has no ${field}`, () => {
      const incomplete = { ...tiedGame, [field]: " " };

      assert.throws(
        () => readSettings(JSON.stringify({ exceptions: [incomplete] })),
        new RegExp(`exception 1 needs a ${field}`),
      );
    });
  }
});
