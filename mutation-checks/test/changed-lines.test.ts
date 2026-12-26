import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { diffWithBase } from "../src/branch-diff.ts";
import { readChangedLines } from "../src/changed-lines.ts";
import { matchPattern } from "../src/git.ts";
import { SampleRepo } from "./sample-repo.ts";

describe("The changed lines in a file's diff", () => {
  test("are the added and edited ones, numbered as they are now", () => {
    const diff = `--- a/src/shop.ts
+++ b/src/shop.ts
@@ -3 +3 @@ export function total() {
-  return 1;
+  return 2;
@@ -10,0 +11,3 @@
+one
+two
+three
`;

    assert.deepEqual(readChangedLines(diff), [3, 11, 12, 13]);
  });

  test("leave out deleted lines, which are no longer there to test", () => {
    assert.deepEqual(readChangedLines("@@ -4,2 +3,0 @@\n-one\n-two\n"), []);
  });
});

describe("The diff of a branch, which decides what is checked", () => {
  const score = "fn score() -> u32 {\n    1\n}\n";

  function diffAfterEditing(
    file: string,
    otherFiles: Record<string, string> = {},
  ): string {
    const repo = new SampleRepo({ [file]: score, ...otherFiles });
    repo.write({ [file]: score.replace("1", "2") });
    process.chdir(repo.directory);
    return diffWithBase({
      baseBranch: "main",
      pathspecs: [matchPattern("src/**/*.rs")],
    });
  }

  test("shows the edited lines of a file that the repo's git attributes call binary", () => {
    const diff = diffAfterEditing("src/score.rs", {
      ".gitattributes": "*.rs -diff\n",
    });

    assert.match(diff, /^\+ {4}2$/m);
  });

  test("names a file as it is, even when the name isn't plain ASCII", () => {
    assert.match(diffAfterEditing("src/é.rs"), /^\+\+\+ b\/src\/é\.rs$/m);
  });
});
