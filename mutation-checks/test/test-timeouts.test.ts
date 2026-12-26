import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { allowSlowTests } from "../src/test-timeouts.ts";

function configure(testTimeout: number, isBrowser: boolean) {
  return {
    testTimeout,
    hookTimeout: 10_000,
    browser: { enabled: isBrowser },
  };
}

describe("Tests that may wait for a slow database", () => {
  test("get at least 30 seconds, so a slow one doesn't make its mutant look caught", () => {
    const config = configure(5000, false);

    allowSlowTests(config);

    assert.equal(config.testTimeout, 30_000);
    assert.equal(config.hookTimeout, 30_000);
  });

  test("keep a longer time that the repo gives them", () => {
    const config = configure(60_000, false);

    allowSlowTests(config);

    assert.equal(config.testTimeout, 60_000);
  });
});

describe("Tests in a browser", () => {
  test("keep the repo's own time, because they wait all of it for an element that a mutant removed", () => {
    const config = configure(5000, true);

    allowSlowTests(config);

    assert.equal(config.testTimeout, 5000);
    assert.equal(config.hookTimeout, 10_000);
  });
});
