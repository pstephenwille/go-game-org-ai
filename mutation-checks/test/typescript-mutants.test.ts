import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, test } from "node:test";
import { SampleRepo } from "./sample-repo.ts";

/** Linux keeps this folder in memory, apart from every disk. */
const OTHER_DISK = "/dev/shm";
const ticket = "https://github.com/org/shop/issues/210";

const untestedBefore = `export function isOdd(count: number): boolean {
  return count % 2 === 1;
}
`;
const discount = `export function isDiscounted(total: number): boolean {
  return total > 100;
}
`;
const startTest = 'import { test } from "vitest";\ntest("starts", () => {});\n';
const thoroughTest = `import { expect, test } from "vitest";
import { isDiscounted } from "../src/shop.ts";

test("only a total over 100 is discounted", () => {
  expect(isDiscounted(101)).toBe(true);
  expect(isDiscounted(100)).toBe(false);
});
`;
const weakTest = thoroughTest.replace(
  "  expect(isDiscounted(100)).toBe(false);\n",
  "",
);

function repoWhoseBranchChanges(files: Record<string, string>): SampleRepo {
  const repo = new SampleRepo({
    "src/shop.ts": untestedBefore,
    "test/start.test.ts": startTest,
  });
  repo.write(files);
  return repo;
}

describe("A branch that changes TypeScript", () => {
  test("is blocked when its tests miss a mutant of a line it changed", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": untestedBefore + discount,
      "test/shop.test.ts": weakTest,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(
      output,
      /src\/shop\.ts:5: replace total > 100 with total >= 100\n {4}return total > 100;/,
    );
  });

  test("passes when its tests catch every mutant of the lines it changed, whatever they miss in older lines", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": untestedBefore + discount,
      "test/shop.test.ts": thoroughTest,
    }).checkChangedMutants();

    assert.equal(passes, true, output);
  });

  test("is blocked when no test runs the lines it changed", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": untestedBefore + discount,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /src\/shop\.ts:4: replace \{… with \{\}/);
  });

  test("passes when an exception with a reason explains the mutant its tests miss", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": untestedBefore + discount,
      "test/shop.test.ts": thoroughTest.replace(
        "isDiscounted(100)",
        "isDiscounted(99)",
      ),
      "mutation-testing.json": JSON.stringify({
        exceptions: [
          {
            file: "src/shop.ts",
            line: "return total > 100;",
            mutation: "replace total > 100 with total >= 100",
            reason: "A total is never exactly 100.",
          },
        ],
      }),
    }).checkChangedMutants();

    assert.equal(passes, true, output);
    assert.match(output, /1 by an exception/);
  });

  test("is blocked when a comment hides a line from Stryker, even with a reason", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": discount.replace(
        "  return",
        "  // Stryker disable next-line all: never exactly 100\n  return",
      ),
      "test/shop.test.ts": weakTest,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /src\/shop\.ts:2/);
  });

  test("can't hide mutants with a Stryker configuration of its own", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": untestedBefore + discount,
      "test/shop.test.ts": weakTest,
      "stryker.config.json":
        '{ "mutator": { "excludedMutations": ["EqualityOperator"] } }',
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /replace total > 100 with total >= 100/);
  });

  test("is blocked by a condition over several lines when only its last line changed", () => {
    const condition = `export function isGift(total: number, isMember: boolean): boolean {
  return (
    total > 100 &&
    total < 500
  );
}
`;
    const repo = new SampleRepo({
      "src/gift.ts": condition,
      "test/gift.test.ts": `import { expect, test } from "vitest";
import { isGift } from "../src/gift.ts";

test("a member gets a gift", () => {
  expect(isGift(200, true)).toBe(true);
});
`,
    });
    repo.write({ "src/gift.ts": condition.replace("total < 500", "isMember") });
    const { passes, output } = repo.checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /with total > 100 \|\| isMember/);
  });

  test("passes when it changes only types, which have no mutants", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/basket.ts": "export interface Basket {\n  total: number;\n}\n",
    }).checkChangedMutants();

    assert.equal(passes, true, output);
    assert.match(output, /all 0 mutants/);
  });

  test("passes when it changes no source", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "README.md": "A shop\n",
    }).checkChangedMutants();

    assert.equal(passes, true, output);
    assert.match(output, /No source changed since main/);
  });

  test("is checked in a file whose name has characters that are special in a pattern", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/[shop].ts": discount,
      "test/shop.test.ts": weakTest.replace("shop.ts", "[shop].ts"),
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /src\/\[shop\]\.ts:2: replace total > 100/);
  });
});

describe("A branch that renames a TypeScript file", () => {
  function repoWhoseBranchRenamesShop(newName: string): SampleRepo {
    const repo = new SampleRepo({
      "src/shop.ts": untestedBefore + discount,
      "test/start.test.ts": startTest,
    });
    repo.move("src/shop.ts", newName);
    return repo;
  }

  test("passes when it edits no line, whatever its tests miss in the file", () => {
    const { passes, output } =
      repoWhoseBranchRenamesShop("src/store.ts").checkChangedMutants();

    assert.equal(passes, true, output);
    assert.match(output, /all 0 mutants/);
  });

  test("is checked on the lines it edits, also when the file becomes a React file", () => {
    const repo = repoWhoseBranchRenamesShop("src/store.tsx");
    repo.write({
      "src/store.tsx": untestedBefore + discount.replace("100", "90"),
    });
    const { passes, output } = repo.checkChangedMutants();

    assert.equal(passes, false, output);
    assert.doesNotMatch(output, /src\/store\.tsx:[12]:/);
    assert.match(output, /src\/store\.tsx:5: replace total > 90/);
  });
});

describe("A TypeScript file that git or Stryker could overlook", () => {
  test("is checked when the repo's git attributes call it binary", () => {
    const { passes, output } = repoWhoseBranchChanges({
      ".gitattributes": "*.ts -diff\n",
      "src/shop.ts": untestedBefore + discount,
      "test/shop.test.ts": weakTest,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /src\/shop\.ts:5: replace total > 100/);
  });

  test("is checked when its name isn't plain ASCII", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/é.ts": discount,
      "test/shop.test.ts": weakTest.replace("shop.ts", "é.ts"),
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /src\/é\.ts:2: replace total > 100/);
  });

  test("may not hide its lines with a comment that imitates the check's own reason, whatever its name", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/é.ts": `// Stryker disable all: Not on a changed line\n${discount}`,
      "test/shop.test.ts": weakTest.replace("shop.ts", "é.ts"),
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /Remove the marker[\s\S]*src\/é\.ts:1/);
  });
});

describe("A source file with another extension that Stryker can break", () => {
  const untypedDiscount = discount.replace(": number): boolean", ")");
  const discountTag =
    "export const DiscountTag = (total) => total > 100 && <b>Discount</b>;\n";

  for (const [extension, source] of Object.entries({
    mts: discount,
    cts: discount,
    js: untypedDiscount,
    mjs: untypedDiscount,
    jsx: discountTag,
  })) {
    test(`is checked when it is .${extension}`, () => {
      const file = `src/shop.${extension}`;
      const { passes, output } = repoWhoseBranchChanges({
        [file]: source,
      }).checkChangedMutants();

      assert.equal(passes, false, output);
      assert.match(output, /src\/shop\.\w+:\d: replace total > 100 with/);
    });
  }

  for (const extension of ["html", "vue", "svelte"]) {
    test(`is refused when it is .${extension}, because the check can't read the code inside it`, () => {
      const file = `src/shop.${extension}`;
      const { passes, output } = repoWhoseBranchChanges({
        [file]: "<script>const total = 100;</script>\n",
      }).checkChangedMutants();

      assert.equal(passes, false, output);
      assert.match(output, new RegExp(`can't check the code in ${file}`));
    });
  }
});

describe("A script in public/, which the site serves as it is", () => {
  const worker = `self.addEventListener("push", (event) => {
  event.show(event.unread > 9 ? "9+" : event.unread);
});
`;
  const workerTest = `import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("a long list of messages is cut short", () => {
  const shown = [];
  const self = { addEventListener: (_type, handler) => {
    handler({ unread: 10, show: (text) => shown.push(text) });
  } };
  new Function("self", readFileSync("public/worker.js", "utf8"))(self);
  expect(shown).toEqual(["9+"]);
});
`;

  test("is checked, although its tests load it without importing it", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "public/worker.js": worker,
      "test/worker.test.ts": workerTest,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(
      output,
      /public\/worker\.js:2: replace event\.unread > 9 with true/,
    );
    assert.doesNotMatch(output, /replace event\.unread > 9 with false/);
  });
});

describe("Tests that run in a browser, and so only in the repo's own folder", () => {
  const testInItsOwnFolder = thoroughTest.replace(
    "() => {",
    '() => {\n  expect(existsSync(".git")).toBe(true);',
  );
  const onGitHub = { GITHUB_ACTIONS: "true" };
  const changes = {
    "src/shop.ts": untestedBefore + discount,
    "test/shop.test.ts": `import { existsSync } from "node:fs";\n${testInItsOwnFolder}`,
    "mutation-testing.json": '{ "testsRunInBrowser": true }',
  };

  test("are run there when the settings say so, and the code is left as it was", () => {
    const repo = repoWhoseBranchChanges(changes);
    const { passes, output } = repo.checkChangedMutants(onGitHub);

    assert.equal(passes, true, output);
    assert.match(output, /The tests catch every mutant/);
    assert.equal(repo.read("src/shop.ts"), changes["src/shop.ts"]);
    assert.deepEqual(repo.listUnstagedChanges(), []);
  });

  test("find every unchanged file as it was, so that an interrupted check leaves little behind", () => {
    const { passes, output } = repoWhoseBranchChanges({
      ...changes,
      "test/unchanged.test.ts": `import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("the first test is as it was", () => {
  expect(readFileSync("test/start.test.ts", "utf8")).toMatch(/^import/);
});
`,
    }).checkChangedMutants(onGitHub);

    assert.equal(passes, true, output);
  });

  test("leave the code as it was when temporary files are on another disk", {
    skip: !existsSync(OTHER_DISK),
  }, () => {
    const repo = repoWhoseBranchChanges(changes);
    const { passes, output } = repo.checkChangedMutants({
      ...onGitHub,
      TMPDIR: OTHER_DISK,
    });

    assert.equal(passes, true, output);
    assert.equal(repo.read("src/shop.ts"), changes["src/shop.ts"]);
    assert.deepEqual(repo.listUnstagedChanges(), []);
  });

  test("leave the code as it was when Stryker is killed", () => {
    const repo = repoWhoseBranchChanges({
      ...changes,
      "test/shop.test.ts": `import { test } from "vitest";

test("runs until the system is out of memory", () => {
  process.kill(process.ppid, "SIGKILL");
  process.kill(process.pid, "SIGKILL");
});
`,
    });
    const { passes, output } = repo.checkChangedMutants(onGitHub);

    assert.equal(passes, false, output);
    assert.match(output, /Stryker could not finish/);
    assert.equal(repo.read("src/shop.ts"), changes["src/shop.ts"]);
    assert.deepEqual(repo.listUnstagedChanges(), []);
  });

  test("stop the check when the settings don't say so", () => {
    const { passes, output } = repoWhoseBranchChanges({
      ...changes,
      "mutation-testing.json": "{}",
    }).checkChangedMutants(onGitHub);

    assert.equal(passes, false, output);
  });

  test("stop the check on a developer's computer, before it touches a file", () => {
    const { passes, output } = repoWhoseBranchChanges(
      changes,
    ).checkChangedMutants({ GITHUB_ACTIONS: "" });

    assert.equal(passes, false, output);
    assert.match(output, /runs only on GitHub/);
    assert.doesNotMatch(output, /Stryker/);
  });

  const discountNumbers = Array.from(Array(20).keys());
  const manyDiscounts = discountNumbers
    .map((number) =>
      discount
        .replace("isDiscounted", `isDiscounted${number}`)
        .replace("100", String(number)),
    )
    .join("");

  test("check a sample of a large change, and say how large it is", () => {
    const { passes, output } = repoWhoseBranchChanges({
      ...changes,
      "src/shop.ts": manyDiscounts,
      "test/shop.test.ts": `import { expect, test } from "vitest";
import * as shop from "../src/shop.ts";

test.each(${JSON.stringify(discountNumbers)})("only a total over %d is discounted", (number) => {
  expect(shop[\`isDiscounted\${number}\`](number + 1)).toBe(true);
  expect(shop[\`isDiscounted\${number}\`](number)).toBe(false);
});
`,
    }).checkChangedMutants(onGitHub);

    assert.equal(passes, true, output);
    assert.match(output, /Stryker tried 40 of the 1\d\d mutants/);
  });

  test("block a large change with every survivor in the sample", () => {
    const { passes, output } = repoWhoseBranchChanges({
      ...changes,
      "src/shop.ts": manyDiscounts,
      "test/shop.test.ts": startTest,
    }).checkChangedMutants(onGitHub);

    assert.equal(passes, false, output);
    assert.equal(output.match(/^- src\/shop\.ts:/gm)?.length, 40);
  });
});

describe("A string that holds only whitespace", () => {
  const whitespaceStrings = {
    "a space between two elements of a page":
      'export const note = <p>Read{" "}<a href="/rules">the rules</a></p>;',
    "a space in an attribute": 'export const label = <a title={" "} />;',
    "a space passed to a function":
      'export const names = Object.keys(globalThis).join(" ");',
    "a line break written as an escape": 'export const lineBreak = "\\n";',
    "a non-breaking space written as an escape":
      'export const gap = "\\u00a0";',
    "a template with one space": "export const gap = ` `;",
    "a template over two lines": "export const lineBreak = `\n  `;",
  };

  for (const [description, code] of Object.entries(whitespaceStrings)) {
    test(`is never tried or counted, such as ${description}`, () => {
      const { passes, output } = repoWhoseBranchChanges({
        "src/note.tsx": `${code}\n`,
      }).checkChangedMutants();

      assert.equal(passes, true, output);
      assert.match(output, /all 0 mutants/);
    });
  }

  test("is the only string left out, and the code around it is still checked", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/note.ts": `export const nothing = "";
export const separator = ", ";
export const joinNames = (first: string, last: string) => \`\${first} \${last}\`;
export const joinWords = (words: string[]) => words.join(" ");
`,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /note\.ts:1: replace "" with/);
    assert.match(output, /note\.ts:2: replace ", " with ""/);
    assert.match(output, /note\.ts:3: replace `\$\{first\} \$\{last\}` with/);
    assert.match(output, /note\.ts:4: replace \(words: string\[\]\) =>/);
    assert.doesNotMatch(output, /replace " " with/);
  });
});

describe("Unfinished TypeScript with a ticket", () => {
  const refund = "export const isRefunded = (total: number) => total > 100;\n";

  test("may have mutants that its tests miss, in that function only", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": `/** Unfinished: ${ticket} */\n${discount}\n${refund}`,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.doesNotMatch(output, /src\/shop\.ts:[23]:/);
    assert.match(output, /src\/shop\.ts:6:/);
  });

  test("passes when it is all that the tests miss", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": `/** Unfinished: ${ticket} */\n${discount}`,
    }).checkChangedMutants();

    assert.equal(passes, true, output);
    assert.match(output, /in unfinished code with a ticket/);
  });
});

describe("Text that another control covers, such as instructions to a model", () => {
  function instructionsAbout(subject: string, manner: string): string {
    return `export const INSTRUCTIONS = \`\\\nAnswer questions about \${${subject}}.\nBe ${manner}.\`;\n`;
  }
  const shopName = 'const SHOP = "the shop";\n';
  const settings = JSON.stringify({
    coveredElsewhere: [
      {
        file: "src/help.ts",
        constant: "INSTRUCTIONS",
        reason: "The answer checks ask the real model.",
      },
    ],
  });

  function repoWhoseBranchRewords(
    after: string,
    settingsFile: string,
  ): SampleRepo {
    const repo = new SampleRepo({
      "src/help.ts": shopName + instructionsAbout("SHOP", "kind"),
      "test/start.test.ts": startTest,
      "mutation-testing.json": settingsFile,
    });
    repo.write({ "src/help.ts": after });
    return repo;
  }
  const reworded = instructionsAbout("SHOP", "brief");

  test("can be reworded without a test when the settings name it", () => {
    const { passes, output } = repoWhoseBranchRewords(
      shopName + reworded,
      settings,
    ).checkChangedMutants();

    assert.equal(passes, true, output);
    assert.match(output, /1 in text covered elsewhere/);
  });

  test("can't be reworded without a test when the settings don't name it", () => {
    const { passes, output } = repoWhoseBranchRewords(
      shopName + reworded,
      "{}",
    ).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /src\/help\.ts:2: replace/);
  });

  test("doesn't excuse other code in its file, or text that has code in it", () => {
    const { passes, output } = repoWhoseBranchRewords(
      shopName + instructionsAbout("SHOP.length > 100", "brief") + discount,
      settings,
    ).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /replace SHOP\.length > 100 with/);
    assert.match(output, /replace total > 100 with/);
    assert.match(output, /src\/help\.ts:2: replace .* with ``/);
  });
});

describe("A test environment that is slow or broken", () => {
  test("can't make a mutant look caught when the tests also fail without it", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": discount,
      "test/shop.test.ts": `import { appendFileSync, readFileSync } from "node:fs";
import { beforeEach } from "vitest";
${weakTest}
beforeEach(() => {
  appendFileSync("runs.txt", "run\\n");
  const runs = readFileSync("runs.txt", "utf8").trim().split("\\n").length;
  if (runs > 1) throw new Error("The database is gone");
});
`,
    }).checkChangedMutants();

    assert.equal(passes, false, output);
    assert.match(output, /The database is gone/);
  });

  test("gives a slow test more time than the repo does, so it doesn't fail by accident", () => {
    const { passes, output } = repoWhoseBranchChanges({
      "src/shop.ts": discount,
      "vitest.config.ts": "export default { test: { testTimeout: 50 } };\n",
      "test/shop.test.ts": thoroughTest.replace(
        "() => {",
        "async () => {\n  await new Promise((resolve) => setTimeout(resolve, 200));",
      ),
    }).checkChangedMutants();

    assert.equal(passes, true, output);
  });
});
