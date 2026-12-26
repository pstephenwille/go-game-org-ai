import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findBrokenRules, findChangedTests } from "../src/repair-rules.ts";

const packageFile = JSON.stringify({
  scripts: { test: "vitest run" },
  dependencies: { "@org/domain": "0.24.0", react: "19.3.1" },
});
const upgrades = [{ name: "@org/domain", from: "0.23.0", to: "0.24.0" }];
const repairedSource = { path: "src/game.ts", status: "modified" } as const;

describe("A repair that may be merged", () => {
  test("changes source code and leaves the upgrade and the checks as they were", () => {
    assert.deepEqual(
      findBrokenRules(upgrades, {
        files: [repairedSource],
        addedLines: [],
        filesCoveredElsewhere: [],
        packageFileBefore: packageFile,
        packageFileAfter: packageFile,
      }),
      [],
    );
  });
});

describe("A repair that may not be merged", () => {
  test("moves a shared package back to an older version", () => {
    const [brokenRule] = findBrokenRules(upgrades, {
      files: [repairedSource],
      addedLines: [],
      filesCoveredElsewhere: [],
      packageFileBefore: packageFile,
      packageFileAfter: packageFile.replace("0.24.0", "0.23.0"),
    });

    assert.match(brokenRule, /@org\/domain.*0\.24\.0/);
  });

  test("changes the scripts that run the checks", () => {
    const [brokenRule] = findBrokenRules(upgrades, {
      files: [repairedSource],
      addedLines: [],
      filesCoveredElsewhere: [],
      packageFileBefore: packageFile,
      packageFileAfter: packageFile.replace("vitest run", "true"),
    });

    assert.match(brokenRule, /scripts/);
  });

  test("changes the repo's workflows, its instructions to agents, or which mutants may survive its tests", () => {
    for (const path of [
      ".github/workflows/check.yml",
      ".claude/settings.json",
      "CLAUDE.md",
      "mutation-testing.json",
    ]) {
      const [brokenRule] = findBrokenRules(upgrades, {
        files: [{ path, status: "modified" }],
        addedLines: [],
        filesCoveredElsewhere: [],
        packageFileBefore: packageFile,
        packageFileAfter: packageFile,
      });

      assert.match(brokenRule, new RegExp(path));
    }
  });

  test("changes text that only a check outside CI can judge, such as instructions to a model", () => {
    const [brokenRule] = findBrokenRules(upgrades, {
      files: [{ path: "src/instructions.ts", status: "modified" }],
      addedLines: [],
      filesCoveredElsewhere: ["src/instructions.ts"],
      packageFileBefore: packageFile,
      packageFileAfter: packageFile,
    });

    assert.match(brokenRule, /src\/instructions\.ts.*no check in CI/);
  });

  test("leaves work unfinished, by skipping a test or marking code as unfinished", () => {
    for (const addedLine of [
      "#[ignore]",
      'test.skip("captures a group", () => {});',
      'test.concurrent.skip("captures a group", () => {});',
      'test("captures a group", { skip: true }, () => {});',
      " * Unfinished: https://github.com/org/shop/issues/210",
    ]) {
      const [brokenRule] = findBrokenRules(upgrades, {
        files: [repairedSource],
        addedLines: [addedLine],
        filesCoveredElsewhere: [],
        packageFileBefore: packageFile,
        packageFileAfter: packageFile,
      });

      assert.match(brokenRule, /unfinished/);
    }
  });
});

describe("The existing tests that a repair changed", () => {
  test("are the ones it modified or deleted, in any of the repos' test folders", () => {
    assert.deepEqual(
      findChangedTests([
        repairedSource,
        { path: "test/game.test.ts", status: "modified" },
        { path: "test/support/player.ts", status: "modified" },
        { path: "tests/captures.rs", status: "deleted" },
        { path: "test-cases/ko.json", status: "modified" },
        { path: "e2e/two-players.ts", status: "modified" },
        { path: "src/lesson.spec.ts", status: "modified" },
      ]),
      [
        "test/game.test.ts",
        "test/support/player.ts",
        "tests/captures.rs",
        "test-cases/ko.json",
        "e2e/two-players.ts",
        "src/lesson.spec.ts",
      ],
    );
  });

  test("leave out the tests it added", () => {
    assert.deepEqual(
      findChangedTests([{ path: "test/new-rule.test.ts", status: "added" }]),
      [],
    );
  });
});
