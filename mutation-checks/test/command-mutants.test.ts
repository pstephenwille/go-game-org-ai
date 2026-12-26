import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { findCommandSurvivors } from "../src/command-mutants.ts";
import type { Mutant } from "../src/survivor.ts";

const ORIGINAL = "one\ntwo\n";

function repoWithNumbers(): string {
  const repo = mkdtempSync(join(tmpdir(), "repo-"));
  mkdirSync(join(repo, "src"));
  writeFileSync(join(repo, "src/numbers.txt"), ORIGINAL);
  return repo;
}

function mutantOfLine(lineNumber: 1 | 2): Mutant {
  const line = ORIGINAL.split("\n")[lineNumber - 1];
  const changed = ORIGINAL.split("\n").with(lineNumber - 1, "changed");
  return {
    file: "src/numbers.txt",
    lineNumber,
    line,
    mutation: `replace ${line}`,
    isUnfinished: false,
    mutatedSource: changed.join("\n"),
  };
}

describe("Mutants of files that only another command tests", () => {
  test("survive when the command still succeeds with the mutant in place", () => {
    const repo = repoWithNumbers();
    const caught = mutantOfLine(1);
    const { mutatedSource: _, ...survivor } = mutantOfLine(2);

    const survivors = findCommandSurvivors(
      repo,
      [caught, mutantOfLine(2)],
      "grep -q one src/numbers.txt",
    );

    assert.deepEqual(survivors, [survivor]);
  });

  test("are tried in a copy, which leaves the repo as it was", () => {
    const repo = repoWithNumbers();

    findCommandSurvivors(
      repo,
      [mutantOfLine(1)],
      "grep -q one src/numbers.txt",
    );

    assert.equal(readFileSync(join(repo, "src/numbers.txt"), "utf8"), ORIGINAL);
  });

  test("prove nothing when the command fails without any mutant, so that is an error", () => {
    assert.throws(
      () => findCommandSurvivors(repoWithNumbers(), [mutantOfLine(1)], "false"),
      /"false" fails before any mutant is made/,
    );
  });
});
