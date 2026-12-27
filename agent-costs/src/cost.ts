import {
  FAST_MODE_TIMES,
  LIST_PRICES,
  LONG_CACHE_WRITE_TIMES_INPUT,
  LONG_PROMPT,
  type Prices,
  SHORT_CACHE_WRITE_TIMES_INPUT,
  US_ONLY_TIMES,
} from "./list-prices.ts";
import type { ModelCall, TokenUsage } from "./session.ts";

export interface TokenCounts {
  input: number;
  shortCacheWrite: number;
  longCacheWrite: number;
  cacheRead: number;
  output: number;
}

const TOKENS_PER_PRICE = 1_000_000;
const DATE_OR_CONTEXT_SIZE = /-\d{8}$|\[1m\]$/g;

export function countTokens(usage: TokenUsage): TokenCounts {
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const longCacheWrite = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  return {
    input: usage.input_tokens,
    shortCacheWrite: Math.max(0, cacheWrite - longCacheWrite),
    longCacheWrite,
    cacheRead: usage.cache_read_input_tokens ?? 0,
    output: usage.output_tokens,
  };
}

function findPrices(model: string, tokens: TokenCounts): Prices | undefined {
  const name = model.replace(DATE_OR_CONTEXT_SIZE, "");
  const promptSize =
    tokens.input +
    tokens.shortCacheWrite +
    tokens.longCacheWrite +
    tokens.cacheRead;
  const isLongPrompt =
    name === LONG_PROMPT.model && promptSize > LONG_PROMPT.moreTokensThan;
  return isLongPrompt ? LONG_PROMPT.prices : LIST_PRICES[name];
}

/** In dollars, or undefined when the model isn't on the price list. */
export function priceCall({ model, usage }: ModelCall): number | undefined {
  const tokens = countTokens(usage);
  const prices = findPrices(model, tokens);
  if (!prices) return undefined;
  const standard =
    tokens.input * prices.input +
    tokens.shortCacheWrite * prices.input * SHORT_CACHE_WRITE_TIMES_INPUT +
    tokens.longCacheWrite * prices.input * LONG_CACHE_WRITE_TIMES_INPUT +
    tokens.cacheRead * prices.cacheRead +
    tokens.output * prices.output;
  const speedFactor = usage.speed === "fast" ? FAST_MODE_TIMES : 1;
  const placeFactor = usage.inference_geo === "us" ? US_ONLY_TIMES : 1;
  return (standard * speedFactor * placeFactor) / TOKENS_PER_PRICE;
}
