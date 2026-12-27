import { countTokens, priceCall, type TokenCounts } from "./cost.ts";
import { PRICES_READ_ON } from "./list-prices.ts";
import type { ModelCall } from "./session.ts";

const SMALLEST_SHOWN_DOLLARS = 0.01;

function describeDollars(dollars: number): string {
  if (dollars === 0) return "$0";
  return dollars < SMALLEST_SHOWN_DOLLARS
    ? `less than $${SMALLEST_SHOWN_DOLLARS}`
    : `$${dollars.toFixed(2)}`;
}

function describeTotal(dollars: number): string {
  const total = describeDollars(dollars);
  return dollars < SMALLEST_SHOWN_DOLLARS ? total : `about ${total}`;
}

function sumPrices(calls: ModelCall[]): number {
  return calls.reduce((sum, call) => sum + (priceCall(call) ?? 0), 0);
}

function addTokens(calls: ModelCall[]): TokenCounts {
  const total: TokenCounts = {
    input: 0,
    shortCacheWrite: 0,
    longCacheWrite: 0,
    cacheRead: 0,
    output: 0,
  };
  for (const { usage } of calls) {
    const tokens = countTokens(usage);
    total.input += tokens.input;
    total.shortCacheWrite += tokens.shortCacheWrite;
    total.longCacheWrite += tokens.longCacheWrite;
    total.cacheRead += tokens.cacheRead;
    total.output += tokens.output;
  }
  return total;
}

function describeModel(model: string, calls: ModelCall[]): string {
  const { input, shortCacheWrite, longCacheWrite, cacheRead, output } =
    addTokens(calls);
  const counts = [input, shortCacheWrite + longCacheWrite, cacheRead, output];
  const cells = counts.map((count) => count.toLocaleString("en-US"));
  return `| ${[model, ...cells].join(" | ")} |`;
}

/** One command can merge several pull requests, and each piece of work counts only once. */
export const COUNTED_BEFORE =
  "Agent cost: counted with the pull request that the agent merged just before this one.";

const WHAT_MUTATION_FIXES_ARE =
  "Mutation fixes are the work from a mutation check that finds survivors until the check passes.";

/** Holds only costs and token counts, because the pull requests are public and the conversation isn't. */
function writeComment(
  dollars: number,
  dollarsForMutationFixes: number,
  calls: ModelCall[],
  explanation: string,
): string {
  const callsByModel = Map.groupBy(calls, ({ model }) => model);
  return `Agent cost: ${describeTotal(dollars)}, including ${describeDollars(dollarsForMutationFixes)} for mutation fixes

| Model | Input tokens | Cache writes | Cache reads | Output tokens |
|---|--:|--:|--:|--:|
${[...callsByModel].map(([model, modelCalls]) => describeModel(model, modelCalls)).join("\n")}

${explanation} ${WHAT_MUTATION_FIXES_ARE}`;
}

export function describeCost(
  calls: ModelCall[],
  mutationFixes: ModelCall[],
): string {
  const unpriced = new Set(
    calls
      .filter((call) => priceCall(call) === undefined)
      .map(({ model }) => model),
  );
  const missing =
    unpriced.size > 0
      ? ` The cost leaves out ${[...unpriced].join(" and ")}, whose price isn't known here.`
      : "";
  return writeComment(
    sumPrices(calls),
    sumPrices(mutationFixes),
    calls,
    `This is an estimate from the tokens in Claude Code's transcripts, at the API's list prices of ${PRICES_READ_ON}.${missing} It covers the work from the go-ahead to the merge, including subagents, and leaves out planning.`,
  );
}

/** Claude Code reports only a total, so the part for mutation fixes is their share of the tokens' price. */
export function describeReportedCost(
  dollars: number,
  calls: ModelCall[],
  mutationFixes: ModelCall[],
): string {
  const shareOfMutationFixes =
    mutationFixes.length > 0 ? sumPrices(mutationFixes) / sumPrices(calls) : 0;
  return writeComment(
    dollars,
    dollars * shareOfMutationFixes,
    calls,
    "The total is what Claude Code reported for the run that repaired this repo, not an estimate. The part for mutation fixes is worked out from the tokens in the run's transcript.",
  );
}
