import type { AgentResponse, ModelCall } from "./session.ts";

export interface Merge {
  url: string;
  mergedAt: number;
}

/**
 * The model calls that count toward each merge, in the order of the merges.
 * The rest of the response that made the last merge counts toward that merge.
 * Later responses are left for the next one.
 */
export function splitBetweenMerges(
  responses: AgentResponse[],
  merges: Merge[],
  countedCallIds: Set<string>,
): ModelCall[][] {
  const callsOfMerges: ModelCall[][] = merges.map(() => []);
  const lastMerge = merges.at(-1);
  if (!lastMerge) return callsOfMerges;
  for (const response of responses) {
    const isBeforeLastMerge = response.startedAt <= lastMerge.mergedAt;
    if (!response.changesCode || !isBeforeLastMerge) continue;
    for (const call of response.calls) {
      if (countedCallIds.has(call.id)) continue;
      const nextMerge = merges.findIndex(({ mergedAt }) => call.at <= mergedAt);
      callsOfMerges.at(nextMerge)?.push(call);
    }
  }
  return callsOfMerges;
}
