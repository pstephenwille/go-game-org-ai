import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, test } from "node:test";
import { needsStryker } from "../src/needs-stryker.ts";

const workflowWithMutationCheck =
  "steps:\n  - uses: org/tools/actions/check-changed-mutants@v1.0.0\n";
const workflowWithoutMutationCheck = "steps:\n  - run: pnpm test\n";

function enterRepo(checkWorkflow: string, sourceFile: string): void {
  const repo = mkdtempSync(join(tmpdir(), "repo-"));
  const files = {
    ".github/workflows/check.yml": checkWorkflow,
    "test/shop.test.ts": "",
    [sourceFile]: "",
  };
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), content);
  }
  execFileSync("git", ["init", "--quiet"], { cwd: repo });
  execFileSync("git", ["add", "."], { cwd: repo });
  process.chdir(repo);
}

describe("Before a repair, Stryker", () => {
  for (const sourceFile of [
    "src/shop.ts",
    "src/shop.tsx",
    "src/shop.js",
    "public/worker.js",
  ]) {
    test(`is installed when the repo's checks use the mutation check and it has ${sourceFile}`, () => {
      enterRepo(workflowWithMutationCheck, sourceFile);

      assert.equal(needsStryker(), true);
    });
  }

  test("is not installed for a Rust repo, whose repair would stop if the installation failed", () => {
    enterRepo(workflowWithMutationCheck, "src/shop.rs");

    assert.equal(needsStryker(), false);
  });

  test("is not installed when the repo's checks don't use the mutation check", () => {
    enterRepo(workflowWithoutMutationCheck, "src/shop.ts");

    assert.equal(needsStryker(), false);
  });
});
