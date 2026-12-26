import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findUnfinishedFunctions } from "../src/unfinished-functions.ts";

const mark = "/** Unfinished: https://github.com/org/shop/issues/210 */";

describe("An unfinished TypeScript function", () => {
  const functions = {
    "a function": "function undo() {\n  return 1;\n}",
    "an exported function": "export async function undo() {\n  return 1;\n}",
    "an arrow function": "export const undo = () => {\n  return 1;\n};",
  };

  for (const [kind, source] of Object.entries(functions)) {
    test(`is ${kind} with the mark directly above it, from its first line to its last`, () => {
      assert.deepEqual(
        findUnfinishedFunctions("undo.ts", `${mark}\n${source}\n`),
        [{ firstLine: 2, lastLine: 4 }],
      );
    });
  }

  test("can be a method of a class, without its other methods", () => {
    const source = `class Game {\n${mark}\nundo() {}\nredo() {}\n}`;

    assert.deepEqual(findUnfinishedFunctions("game.ts", source), [
      { firstLine: 3, lastLine: 3 },
    ]);
  });

  test("can be a component in a file with JSX", () => {
    const source = `${mark}\nconst Undo = () => <button>Undo</button>;`;

    assert.deepEqual(findUnfinishedFunctions("undo.tsx", source), [
      { firstLine: 2, lastLine: 2 },
    ]);
  });
});

describe("The mark of unfinished work", () => {
  const withoutEffect = {
    "above a class, because it is for one function": `${mark}\nclass Game { undo() {} }`,
    "above a value that is not a function": `${mark}\nconst limit = 1;`,
    "with an empty line below it": `${mark}\n\nfunction undo() {}`,
    "in a line comment":
      "// Unfinished: https://github.com/org/shop/issues/210\nfunction undo() {}",
  };

  for (const [place, source] of Object.entries(withoutEffect)) {
    test(`excuses nothing ${place}`, () => {
      assert.deepEqual(findUnfinishedFunctions("undo.ts", source), []);
    });
  }
});

describe("An unfinished function in a file without types", () => {
  for (const file of ["src/shop.js", "src/shop.jsx", "src/shop.mjs"]) {
    test(`is found in ${file}, also when it returns markup`, () => {
      const source =
        "/** Unfinished: https://github.com/org/shop/issues/210 */\nexport const DiscountTag = () => <b>Discount</b>;\n";

      assert.deepEqual(findUnfinishedFunctions(file, source), [
        { firstLine: 2, lastLine: 2 },
      ]);
    });
  }
});
