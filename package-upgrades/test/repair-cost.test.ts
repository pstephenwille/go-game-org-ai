import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { LIST_PRICES } from "../../agent-costs/src/list-prices.ts";
import {
  assistantLine,
  asTranscript,
  resultLine,
  userLine,
} from "../../agent-costs/test/transcript-lines.ts";
import { MODEL } from "../src/claude-repair-agent.ts";
import { upgradeSharedPackages } from "../src/upgrade-shared-packages.ts";
import { FakeRepo } from "./fake-repo.ts";

const SURVIVORS =
  "No test fails when these changes are made to the lines this branch changed:\n- src/shop.ts:2: replace > with >=";
const PASSED =
  "The tests catch every mutant that was tried of the lines this branch changed.";

function minute(count: number): string {
  return new Date(Date.UTC(2027, 0, 1, 10, count)).toISOString();
}

function work(id: string, at: string) {
  return assistantLine({ id, at, tokens: { output: 10_000 } });
}

const start = userLine("prompt-1", minute(0));
const repairs = work("repairs", minute(1));
const checkFindsSurvivors = resultLine("check-1", minute(2), SURVIVORS);
const addsTest = work("adds-test", minute(3));
const checkPasses = resultLine("check-2", minute(4), PASSED);
const reports = [work("reports", minute(5)), work("ends", minute(6))];

function writeTranscript(lines: unknown[]): string {
  const file = join(mkdtempSync(join(tmpdir(), "repair-cost-")), "run.jsonl");
  writeFileSync(file, asTranscript(lines));
  return file;
}

function repairWith({
  transcript,
  commentingFails = false,
}: {
  transcript?: string;
  commentingFails?: boolean;
}) {
  const repo = new FakeRepo({
    sharedPackages: [
      { name: "@org/domain", installed: "0.23.0", newest: "0.24.0" },
    ],
    checksPass: false,
    repair: { commentingFails },
  });
  const outcome = upgradeSharedPackages(repo, {
    repair: () => ({
      repaired: true,
      summary: "Renamed the field.",
      testChanges: "",
      costInDollars: 2,
      transcript,
    }),
  });
  return { repo, outcome, pullRequest: repo.pullRequests[0] };
}

describe("After the repair agent's pull request is merged, a comment on it gives the cost", () => {
  test("with the part that went to mutation fixes, in the same words as for any other pull request", () => {
    const transcript = writeTranscript([
      start,
      repairs,
      checkFindsSurvivors,
      addsTest,
      checkPasses,
      ...reports,
    ]);

    const { pullRequest } = repairWith({ transcript });

    assert.equal(pullRequest.comments.length, 1);
    const [firstLine] = pullRequest.comments[0].split("\n");
    assert.equal(
      firstLine,
      "Agent cost: about $2.00, including $0.50 for mutation fixes",
    );
  });

  test("with $0 for mutation fixes when no check found survivors", () => {
    const transcript = writeTranscript([start, repairs, checkPasses]);

    const { pullRequest } = repairWith({ transcript });

    assert.match(
      pullRequest.comments[0],
      /^Agent cost: about \$2\.00, including \$0 for mutation fixes\n/,
    );
  });

  test("as the figure that Claude Code reported, not an estimate, with the tokens of each model", () => {
    const transcript = writeTranscript([start, repairs]);

    const [comment] = repairWith({ transcript }).pullRequest.comments;

    assert.match(comment, /Claude Code reported .*not an estimate/);
    assert.doesNotMatch(comment, /This is an estimate/);
    assert.match(comment, /\| claude-opus-5-6 \| 0 \| 0 \| 0 \| 10,000 \|/);
  });

  test("and nothing from the agent's conversation", () => {
    const transcript = writeTranscript([start, repairs]);

    const [comment] = repairWith({ transcript }).pullRequest.comments;

    assert.doesNotMatch(comment, /secret/i);
  });
});

describe("A merged repair is still released when its cost comment is missing", () => {
  const cases = {
    "GitHub refuses the comment": {
      transcript: writeTranscript([start, repairs]),
      commentingFails: true,
    },
    "the run's transcript can't be found": { transcript: undefined },
    "the run's transcript can't be read": { transcript: "/no/such/run.jsonl" },
  };
  for (const [situation, setup] of Object.entries(cases)) {
    test(`because ${situation}`, () => {
      const { repo, outcome, pullRequest } = repairWith(setup);

      assert.equal(outcome, "repaired");
      assert.equal(repo.releasesStarted, 1);
      assert.deepEqual(pullRequest.comments, []);
    });
  }
});

test("The price of the model that repairs upgrades is known, so its mutation fixes can be worked out", () => {
  assert.ok(LIST_PRICES[MODEL]);
});
