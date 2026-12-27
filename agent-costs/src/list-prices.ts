/** In dollars for a million tokens. */
export interface Prices {
  input: number;
  cacheRead: number;
  output: number;
}

/** From https://platform.claude.com/docs/en/about-claude/pricing */
export const PRICES_READ_ON = "December 27, 2026";

export const LIST_PRICES: Record<string, Prices> = {
  "claude-fable-5-2": { input: 8, cacheRead: 0.2, output: 40 },
  "claude-fable-5-1": { input: 10, cacheRead: 0.25, output: 50 },
  "claude-fable-5": { input: 10, cacheRead: 1, output: 50 },
  "claude-opus-5-6": { input: 4, cacheRead: 0.2, output: 20 },
  "claude-opus-5-5": { input: 4, cacheRead: 0.2, output: 20 },
  "claude-opus-5": { input: 5, cacheRead: 0.5, output: 25 },
  "claude-opus-4-8": { input: 5, cacheRead: 0.5, output: 25 },
  "claude-opus-4-7": { input: 5, cacheRead: 0.5, output: 25 },
  "claude-opus-4-6": { input: 5, cacheRead: 0.5, output: 25 },
  "claude-opus-4-5": { input: 5, cacheRead: 0.5, output: 25 },
  "claude-sonnet-5-6": { input: 2, cacheRead: 0.1, output: 10 },
  "claude-sonnet-5-5": { input: 2, cacheRead: 0.1, output: 10 },
  "claude-sonnet-5": { input: 2, cacheRead: 0.2, output: 10 },
  "claude-sonnet-4-6": { input: 3, cacheRead: 0.3, output: 15 },
  "claude-sonnet-4-5": { input: 3, cacheRead: 0.3, output: 15 },
  "claude-haiku-5-5": { input: 0.1, cacheRead: 0.01, output: 0.5 },
  "claude-haiku-4-5": { input: 1, cacheRead: 0.1, output: 5 },
};

export const LONG_PROMPT = {
  model: "claude-haiku-5-5",
  moreTokensThan: 100_000,
  prices: { input: 0.5, cacheRead: 0.05, output: 2.5 },
};

export const SHORT_CACHE_WRITE_TIMES_INPUT = 1.25;
export const LONG_CACHE_WRITE_TIMES_INPUT = 2;
export const FAST_MODE_TIMES = 2;
export const US_ONLY_TIMES = 1.1;
