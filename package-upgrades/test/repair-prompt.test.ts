import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { writeRepairPrompt } from "../src/repair-prompt.ts";

const request = {
  upgrades: [{ name: "@org/domain", from: "0.23.1", to: "0.24.0" }],
  failedChecksLog: "/tmp/failed-checks.log",
};

describe("The repair agent's instructions for checking changed mutants", () => {
  for (const mainBranch of ["main", "master"]) {
    it(`compare with the repo's own main branch when it is ${mainBranch}`, () => {
      const prompt = writeRepairPrompt(request, mainBranch);

      assert.match(
        prompt,
        new RegExp(`check-changed-mutants-cli\\.ts origin/${mainBranch}\``),
      );
    });
  }
});
