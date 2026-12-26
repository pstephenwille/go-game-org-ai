import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  findSkippedTestsWithoutTicket,
  findTickets,
  isMarkedUnfinished,
} from "../src/unfinished-work.ts";

const ticket = "https://github.com/org/shop/issues/210";

import { SampleRepo } from "./sample-repo.ts";

describe("A skipped test", () => {
  const skippedTests = {
    "a TypeScript test": 'test.skip("undoes a Move", () => {});',
    "a group of TypeScript tests": 'describe.skip("Undo", () => {});',
    "a TypeScript test still to be written": 'it.todo("undoes a Move");',
    "a TypeScript test with another modifier":
      'test.concurrent.skip("undoes a Move", () => {});',
    "a TypeScript test skipped by an option":
      'test("undoes a Move", { skip: true }, () => {});',
    "a Rust test": "#[test]\n#[ignore]\nfn undoes_a_move() {}",
    "a Rust test ignored with a reason":
      '#[test]\n#[ignore = "undo is unfinished"]\nfn undoes_a_move() {}',
  };

  for (const [kind, source] of Object.entries(skippedTests)) {
    test(`is refused without a ticket: ${kind}`, () => {
      const found = findSkippedTestsWithoutTicket({ "undo.test": source });

      assert.equal(found.length, 1);
      assert.match(found[0], /^undo\.test:\d+$/);
    });

    test(`is allowed with its ticket's full URL in a block comment above it: ${kind}`, () => {
      const explained = `/**\n * Undo is unfinished.\n * ${ticket}\n */\n${source}`;

      assert.deepEqual(
        findSkippedTestsWithoutTicket({ "undo.test": explained }),
        [],
      );
    });
  }

  test("is refused when the ticket is in a line comment", () => {
    const source = `// ${ticket}\ntest.skip("undoes a Move", () => {});`;

    assert.deepEqual(findSkippedTestsWithoutTicket({ "undo.test": source }), [
      "undo.test:2",
    ]);
  });

  test("is refused when the ticket is only a number", () => {
    const source = '/** See #210. */\ntest.skip("undoes a Move", () => {});';

    assert.deepEqual(findSkippedTestsWithoutTicket({ "undo.test": source }), [
      "undo.test:2",
    ]);
  });

  test("is refused when the block comment above belongs to another test", () => {
    const source = `/** ${ticket} */\ntest.skip("undoes", () => {});\n\ntest.skip("redoes", () => {});`;

    assert.deepEqual(findSkippedTestsWithoutTicket({ "undo.test": source }), [
      "undo.test:4",
    ]);
  });
});

describe("Unfinished code", () => {
  test("is marked by a block comment that says so and has its ticket's full URL", () => {
    assert.equal(
      isMarkedUnfinished(
        `/**\n * Unfinished: ${ticket}\n */\nfn undo() -> bool {\n    true\n}`,
      ),
      true,
    );
  });

  test("can have the URL in angle brackets, which Rust's linter asks for", () => {
    assert.deepEqual(
      findTickets({
        "undo.rs": `/** Unfinished: <${ticket}> */\nfn undo() {}`,
      }),
      [{ url: ticket, places: ["undo.rs:1"] }],
    );
  });

  test("is not marked by a ticket that is only mentioned", () => {
    assert.equal(
      isMarkedUnfinished(`/** Decided in ${ticket}. */\nfn undo() {}`),
      false,
    );
  });
});

describe("The tickets to check", () => {
  test("are those of skipped tests and unfinished code, each once, with the places that name them", () => {
    const sources = {
      "undo.test": `/** ${ticket} */\ntest.skip("undoes a Move", () => {});`,
      "undo.rs": `/** Unfinished: ${ticket} */\nfn undo() {}`,
      "score.rs":
        "/** Decided in https://github.com/org/shop/issues/9. */\nfn score() {}",
    };

    assert.deepEqual(findTickets(sources), [
      { url: ticket, places: ["undo.test:2", "undo.rs:1"] },
    ]);
  });
});

describe("A skipped test without a ticket", () => {
  for (const extension of ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs"]) {
    test(`is found in a .${extension} file`, () => {
      const file = `test/shop.test.${extension}`;
      const { passes, output } = new SampleRepo({
        [file]: 'test.skip("discounts a total over 100", () => {});\n',
      }).checkUnfinishedWorkWithoutTickets();

      assert.equal(passes, false, output);
      assert.match(output, new RegExp(`${file}:1 skips a test`));
    });
  }
});
