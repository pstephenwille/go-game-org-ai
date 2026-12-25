import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { readAgentReport } from "../src/agent-report.ts";

describe("What the repair agent reports", () => {
  test("is its own account of the repair, with what the run cost", () => {
    const output = JSON.stringify({
      subtype: "success",
      is_error: false,
      total_cost_usd: 1.234,
      structured_output: {
        repaired: true,
        summary: "Renamed the field.",
        testChanges: "",
      },
    });

    assert.deepEqual(readAgentReport(output), {
      repaired: true,
      summary: "Renamed the field.",
      testChanges: "",
      costInDollars: 1.234,
    });
  });

  test("is a failed repair when it runs out of money", () => {
    const report = readAgentReport(
      JSON.stringify({
        subtype: "error_max_budget_usd",
        is_error: true,
        total_cost_usd: 5.02,
      }),
    );

    assert.equal(report.repaired, false);
    assert.match(report.summary, /spending limit/);
    assert.equal(report.costInDollars, 5.02);
  });

  test("is a failed repair, with the reason, when Claude can't be reached", () => {
    const report = readAgentReport(
      JSON.stringify({
        subtype: "success",
        is_error: true,
        total_cost_usd: 0,
        result: "Invalid API key",
      }),
    );

    assert.equal(report.repaired, false);
    assert.match(report.summary, /Invalid API key/);
  });

  test("is a failed repair when it ends without saying what it did", () => {
    const report = readAgentReport("");

    assert.equal(report.repaired, false);
    assert.match(report.summary, /no report/);
  });
});
