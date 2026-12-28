import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findPassedRequiredChecks } from "../src/required-checks.ts";

const requireChecks = (...names: string[]) => ({
  type: "required_status_checks",
  parameters: {
    required_status_checks: names.map((context) => ({ context })),
  },
});
const passedTests = { name: "check", conclusion: "success" };
const passedMutationCheck = { name: "changed-mutants", conclusion: "success" };

describe("After an upgrade's checks ran, the checks recorded as passed", () => {
  test("are the ones that the main branch requires", () => {
    assert.deepEqual(
      findPassedRequiredChecks(
        [requireChecks("check", "changed-mutants")],
        [
          passedTests,
          passedMutationCheck,
          { name: "lint", conclusion: "success" },
        ],
      ),
      ["check", "changed-mutants"],
    );
  });

  test("are none when the main branch requires no checks", () => {
    assert.deepEqual(
      findPassedRequiredChecks([{ type: "deletion" }], [passedTests]),
      [],
    );
  });

  test("leave out a required check that failed or was skipped", () => {
    assert.deepEqual(
      findPassedRequiredChecks(
        [requireChecks("check", "changed-mutants", "lint")],
        [
          passedTests,
          { name: "changed-mutants", conclusion: "failure" },
          { name: "lint", conclusion: "skipped" },
        ],
      ),
      ["check"],
    );
  });

  test("leave out a required check that never ran", () => {
    assert.deepEqual(
      findPassedRequiredChecks(
        [requireChecks("check", "changed-mutants")],
        [passedTests],
      ),
      ["check"],
    );
  });

  test("name a check once when two rules require it", () => {
    assert.deepEqual(
      findPassedRequiredChecks(
        [requireChecks("check"), requireChecks("check")],
        [passedTests],
      ),
      ["check"],
    );
  });
});
