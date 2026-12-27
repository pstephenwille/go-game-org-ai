import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { priceCall } from "../src/cost.ts";
import type { ModelCall } from "../src/session.ts";
import { describeUsage, type Tokens } from "./transcript-lines.ts";

const MILLION = 1_000_000;

function costOf(
  model: string,
  tokens: Tokens,
  usage: Partial<ModelCall["usage"]> = {},
): number | undefined {
  return priceCall({
    id: "call",
    at: 0,
    model,
    usage: { ...describeUsage(tokens), ...usage },
  });
}

function assertCosts(actual: number | undefined, expected: number): void {
  assert.ok(actual !== undefined && Math.abs(actual - expected) < 1e-9);
}

describe("The list price of a model call", () => {
  test("charges each kind of token at its own rate", () => {
    assertCosts(costOf("claude-opus-5-6", { input: MILLION }), 4);
    assertCosts(costOf("claude-opus-5-6", { shortCacheWrite: MILLION }), 5);
    assertCosts(costOf("claude-opus-5-6", { longCacheWrite: MILLION }), 8);
    assertCosts(costOf("claude-opus-5-6", { cacheRead: MILLION }), 0.2);
    assertCosts(costOf("claude-opus-5-6", { output: MILLION }), 20);
  });

  test("is higher for a Haiku 5.5 prompt over 100,000 tokens", () => {
    assertCosts(
      costOf("claude-haiku-5-5", { cacheRead: 100_000, output: 10_000 }),
      0.006,
    );
    assertCosts(
      costOf("claude-haiku-5-5", { cacheRead: 100_001, output: 10_000 }),
      0.03000005,
    );
  });

  test("doubles in fast mode", () => {
    assertCosts(
      costOf("claude-opus-5-6", { output: MILLION }, { speed: "fast" }),
      40,
    );
  });

  test("is a tenth higher when the model must run in the US", () => {
    assertCosts(
      costOf("claude-opus-5-6", { output: MILLION }, { inference_geo: "us" }),
      22,
    );
  });

  test("is the same for a dated name of the model", () => {
    assertCosts(costOf("claude-haiku-4-5-20251001", { output: MILLION }), 5);
  });

  test("is unknown for a model that isn't on the list", () => {
    assert.equal(costOf("claude-opus-9", { output: MILLION }), undefined);
  });
});
