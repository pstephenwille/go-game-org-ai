import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { AgentResponse } from "../src/session.ts";
import { splitBetweenMerges } from "../src/split.ts";
import { describeUsage } from "./transcript-lines.ts";

function response(
  startedAt: number,
  callTimes: number[],
  changesCode = true,
): AgentResponse {
  return {
    startedAt,
    changesCode,
    calls: callTimes.map((at) => ({
      id: `call-${at}`,
      at,
      model: "claude-opus-5-6",
      usage: describeUsage(),
    })),
  };
}

const first = { url: "first", mergedAt: 30 };
const second = { url: "second", mergedAt: 60 };

function callIdsOf(
  responses: AgentResponse[],
  merges = [first],
  counted: string[] = [],
) {
  return splitBetweenMerges(responses, merges, new Set(counted)).map((calls) =>
    calls.map(({ at }) => at),
  );
}

describe("The work that counts toward a merged pull request", () => {
  test("is every response that changed something since the merge before it", () => {
    const building = response(1, [1, 5]);
    const merging = response(20, [20, 25]);

    assert.deepEqual(callIdsOf([building, merging]), [[1, 5, 20, 25]]);
  });

  test("leaves out a response that only talked", () => {
    const planning = response(1, [1, 5], false);
    const merging = response(20, [20]);

    assert.deepEqual(callIdsOf([planning, merging]), [[20]]);
  });

  test("includes the rest of the response that merged it", () => {
    assert.deepEqual(callIdsOf([response(20, [20, 35, 40])]), [[20, 35, 40]]);
  });

  test("leaves out work that was already counted", () => {
    assert.deepEqual(
      callIdsOf([response(1, [1, 5]), response(20, [20])], [first], ["call-5"]),
      [[1, 20]],
    );
  });

  test("leaves a response after the merge for the next pull request", () => {
    const merging = response(20, [20]);
    const next = response(50, [50]);

    assert.deepEqual(callIdsOf([merging, next]), [[20]]);
    assert.deepEqual(callIdsOf([merging, next], [first, second]), [[20], [50]]);
  });

  test("is split at the first merge when one response merges two", () => {
    assert.deepEqual(callIdsOf([response(20, [20, 35, 70])], [first, second]), [
      [20],
      [35, 70],
    ]);
  });
});
