import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readChangedLines } from "../src/changed-lines.ts";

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
