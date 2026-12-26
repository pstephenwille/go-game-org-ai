import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readSettings } from "../src/settings.ts";

const tiedGame = {
  file: "src/score.rs",
  line: "let winner = if black.total > white.total {",
  mutation: "replace > with >= in score",
  reason: "Scores are never equal, because Komi is 7.5.",
};

const greeting = {
  file: "src/greeting.ts",
  constant: "GREETING",
  reason: "An editor reads every greeting.",
};

describe("A repo's mutation testing settings", () => {
  test("list its exceptions, each with a reason", () => {
    assert.deepEqual(readSettings(JSON.stringify({ exceptions: [tiedGame] })), {
      exceptions: [tiedGame],
      coveredElsewhere: [],
      testsRunInBrowser: false,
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
      coveredElsewhere: [],
      testsRunInBrowser: false,
      testedByCommand,
    });
  });

  test("can say that the tests run in a browser", () => {
    const { testsRunInBrowser } = readSettings('{ "testsRunInBrowser": true }');

    assert.equal(testsRunInBrowser, true);
  });

  test("can name text that another control covers, with the reason", () => {
    const { coveredElsewhere } = readSettings(
      JSON.stringify({ coveredElsewhere: [greeting] }),
    );

    assert.deepEqual(coveredElsewhere, [greeting]);
  });

  for (const field of ["file", "constant", "reason"]) {
    test(`are refused when text covered elsewhere has no ${field}`, () => {
      const incomplete = { ...greeting, [field]: " " };

      assert.throws(
        () => readSettings(JSON.stringify({ coveredElsewhere: [incomplete] })),
        new RegExp(`coveredElsewhere 1 needs a ${field}`),
      );
    });
  }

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
