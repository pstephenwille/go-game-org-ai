import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { findTextConstants } from "../src/text-constants.ts";

function namesIn(source: string): string[] {
  return findTextConstants("help.ts", source).map(({ name }) => name);
}

describe("A text constant", () => {
  const constants = {
    "a quoted string": 'const HELP = "Be kind.";',
    "a template": "const HELP = `Be\nkind.`;",
    "a template with a named value in it": `const HELP = \`Visit \${ADDRESS}.\`;`,
    "exported text": 'export const HELP = "Be kind.";',
  };

  for (const [kind, source] of Object.entries(constants)) {
    test(`can be ${kind}`, () => {
      assert.deepEqual(namesIn(source), ["HELP"]);
    });
  }

  test("reaches from its opening quote to its closing one", () => {
    assert.deepEqual(
      findTextConstants("help.ts", "const HELP = `Be\nkind.`;"),
      [
        {
          name: "HELP",
          start: { line: 1, column: 14 },
          end: { line: 2, column: 7 },
        },
      ],
    );
  });
});

describe("What isn't a text constant", () => {
  const others = {
    "a constant that holds code": "const HELP = () => 'Be kind.';",
    "text chosen by a condition": "const HELP = isNew ? 'Hi' : 'Hello';",
    "a template that calls a function": `const HELP = \`\${loadRules()}\`;`,
    "a template that chooses its text": `const HELP = \`\${isNew ? 'Hi' : ''}\`;`,
    "a variable that can change": 'let HELP = "Be kind.";',
    "text inside a function": 'function help() { const HELP = "Be kind."; }',
  };

  for (const [kind, source] of Object.entries(others)) {
    test(`is ${kind}`, () => {
      assert.deepEqual(namesIn(source), []);
    });
  }
});
