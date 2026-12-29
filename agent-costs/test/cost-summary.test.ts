import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { describeAsBadge, readPostedCost } from "../src/cost-summary.ts";
import { COUNTED_BEFORE, describeCost } from "../src/describe-cost.ts";
import type { ModelCall } from "../src/session.ts";
import { describeUsage } from "./transcript-lines.ts";

const OWNER = "pstephenwille";
const REPAIR_WORKFLOW = "github-actions";

function callWithOutput(output: number): ModelCall {
  return {
    id: "call",
    at: 0,
    model: "claude-opus-5-6",
    usage: describeUsage({ output }),
  };
}

function costComment(outputTokens: number): string {
  return describeCost([callWithOutput(outputTokens)], []);
}

describe("The posted cost of a pull request", () => {
  test("is the total in the comment that the agent posted", () => {
    const comments = [
      { author: OWNER, body: "Tried on the live site." },
      { author: OWNER, body: costComment(25_000) },
    ];
    assert.equal(readPostedCost(comments), 0.5);
  });

  test("counts when the repair agent's workflow posted it", () => {
    const comments = [{ author: REPAIR_WORKFLOW, body: costComment(25_000) }];
    assert.equal(readPostedCost(comments), 0.5);
  });

  test("is not read from a stranger's comment, because anyone can comment on a public pull request", () => {
    const comments = [{ author: "stranger", body: costComment(25_000) }];
    assert.equal(readPostedCost(comments), undefined);
  });

  test("is unknown when it was counted with another pull request", () => {
    const comments = [{ author: OWNER, body: COUNTED_BEFORE }];
    assert.equal(readPostedCost(comments), undefined);
  });

  test("is unknown when no cost was posted", () => {
    assert.equal(readPostedCost([]), undefined);
  });

  test("of less than a cent counts as one cent", () => {
    const comments = [{ author: OWNER, body: costComment(1) }];
    assert.equal(readPostedCost(comments), 0.01);
  });
});

describe("The badge for what a pull request costs", () => {
  test("shows the median, the middle half and the number of pull requests, whatever their order", () => {
    assert.deepEqual(describeAsBadge([5, 1, 3, 2, 4]), {
      schemaVersion: 1,
      label: "cost per pull request, last 30 days",
      message: "$3.00, usually $2.00 to $4.00 (5 pull requests)",
    });
  });

  test("takes the point between two pull requests when none is exactly in the middle", () => {
    assert.equal(
      describeAsBadge([1, 2, 3, 4]).message,
      "$2.50, usually $1.75 to $3.25 (4 pull requests)",
    );
  });

  test("isn't stretched by one unusually large pull request", () => {
    assert.equal(
      describeAsBadge([1, 2, 3, 4, 500]).message,
      "$3.00, usually $2.00 to $4.00 (5 pull requests)",
    );
  });

  test("says so when no pull request has a posted cost", () => {
    assert.equal(describeAsBadge([]).message, "none recorded");
  });
});
