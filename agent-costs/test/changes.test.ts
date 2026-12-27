import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { changesCode } from "../src/changes.ts";

function runs(command: string): boolean {
  return changesCode({ name: "Bash", input: { command } });
}

describe("A response is building, not planning, when one of its tool calls", () => {
  for (const command of [
    'git commit -m "Add the test"',
    "git -C ../go-game-engine push origin main",
    "git add -A && git commit -qm done",
    "gh pr create --fill",
    "gh pr merge 12 --squash",
    "sed -i 's/one/two/' src/shop.ts",
    "cat > src/shop.ts <<'END'\nexport const one = 1;\nEND",
    "echo done >> notes.md",
    "printf hello | tee src/hello.txt",
    "python3 - <<'END'\nopen('src/shop.ts', 'w').write(code)\nEND",
  ]) {
    test(`runs ${command.split("\n")[0]}`, () => {
      assert.equal(runs(command), true);
    });
  }

  for (const name of ["Edit", "Write", "NotebookEdit"]) {
    test(`is ${name} on a file of a repo`, () => {
      const input = { file_path: "/home/someone/projects/shop/src/shop.ts" };
      assert.equal(changesCode({ name, input }), true);
    });
  }
});

describe("A response is only planning when its tool calls", () => {
  for (const command of [
    "git log --oneline -5",
    "gh pr view 12",
    "npm test 2>&1 | tail -5",
    "ls > /dev/null 2>/dev/null",
    "gh issue view 3 > /tmp/issue.md",
    'node -e "const isLong = (text) => text.length > limit"',
    "python3 - <<'END'\nif total > limit: print(total)\nEND",
    'grep -rn "git commit" docs',
  ]) {
    test(`only run ${command.split("\n")[0]}`, () => {
      assert.equal(runs(command), false);
    });
  }

  for (const file_path of ["/tmp/draft.md", "/home/someone/.claude/plan.md"]) {
    test(`only write ${file_path}, which belongs to no repo`, () => {
      assert.equal(changesCode({ name: "Write", input: { file_path } }), false);
    });
  }

  test("only read", () => {
    const input = { file_path: "/home/someone/projects/shop/src/shop.ts" };
    assert.equal(changesCode({ name: "Read", input }), false);
  });
});
