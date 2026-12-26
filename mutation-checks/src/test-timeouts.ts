const SLOW_TEST_IN_MILLISECONDS = 30_000;

export interface TestTimeouts {
  testTimeout: number;
  hookTimeout: number;
  browser: { enabled: boolean };
}

/**
 * A slow database can hold tests up, and a test that times out makes its mutant look caught.
 * A browser test keeps the repo's own limit, because it waits until then for an element that a mutant removed.
 */
export function allowSlowTests(config: TestTimeouts): void {
  if (config.browser.enabled) return;
  config.testTimeout = Math.max(config.testTimeout, SLOW_TEST_IN_MILLISECONDS);
  config.hookTimeout = Math.max(config.hookTimeout, SLOW_TEST_IN_MILLISECONDS);
}
