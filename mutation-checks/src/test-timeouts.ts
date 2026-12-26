const SLOW_TEST_IN_MILLISECONDS = 30_000;
const LONGEST_BROWSER_TEST_IN_MILLISECONDS = 6000;

export interface TestTimeouts {
  testTimeout: number;
  hookTimeout: number;
  browser: { enabled: boolean };
}

/** A slow database can hold tests up, and a test that times out makes its mutant look caught. */
export function allowSlowTests(config: TestTimeouts): void {
  if (config.browser.enabled) return;
  config.testTimeout = Math.max(config.testTimeout, SLOW_TEST_IN_MILLISECONDS);
  config.hookTimeout = Math.max(config.hookTimeout, SLOW_TEST_IN_MILLISECONDS);
}

/**
 * A browser test whose element is gone waits until its time is up, so with the
 * usual 15 seconds a large change takes too long to check. A limit too short for
 * this machine can't hide a mutant, because the tests must pass within it too.
 */
export function limitBrowserTests(config: TestTimeouts): void {
  if (!config.browser.enabled) return;
  config.testTimeout = Math.min(
    config.testTimeout,
    LONGEST_BROWSER_TEST_IN_MILLISECONDS,
  );
}
