import { readFileSync } from "node:fs";
import { text } from "node:stream/consumers";
import { setTimeout as wait } from "node:timers/promises";
import { COUNTED_BEFORE, describeCost } from "./describe-cost.ts";
import { findMergesOf, isInCodeRepo, postComment } from "./github.ts";
import { Ledger, withLock } from "./ledger.ts";
import { isFixingMutants } from "./mutation-fixes.ts";
import { readSession } from "./session.ts";
import { splitBetweenMerges } from "./split.ts";

const TRANSCRIPT_CHECK_IN_MILLISECONDS = 250;
const LONGEST_WAIT_IN_MILLISECONDS = 10_000;

interface StopEvent {
  transcript_path: string;
  last_assistant_message?: string;
}

/** Claude Code calls this hook before it has written the end of the response. */
async function waitForEndOfResponse({
  transcript_path,
  last_assistant_message,
}: StopEvent): Promise<void> {
  if (!last_assistant_message) return;
  const ending = JSON.stringify(last_assistant_message).slice(1, -1);
  const deadline = Date.now() + LONGEST_WAIT_IN_MILLISECONDS;
  while (
    !readFileSync(transcript_path, "utf8").includes(ending) &&
    Date.now() < deadline
  ) {
    await wait(TRANSCRIPT_CHECK_IN_MILLISECONDS);
  }
}

function postCosts(transcript: string, directory: string): void {
  const session = readSession(transcript);
  const startOfResponse = session.responses.at(-1)?.startedAt ?? Date.now();
  const ledger = new Ledger(directory, startOfResponse);
  const allMerges = findMergesOf(session);
  const mergeTimes = allMerges.map(({ mergedAt }) => mergedAt);
  const merges = allMerges.filter((merge) => !ledger.hasCounted(merge));
  const callsOfMerges = splitBetweenMerges(
    session.responses,
    merges,
    ledger.countedCallIds,
  );
  merges.forEach((merge, index) => {
    const calls = callsOfMerges[index];
    const mutationFixes = calls.filter(({ at }) =>
      isFixingMutants(at, session.mutationChecks, mergeTimes),
    );
    const isNew = merge.mergedAt >= ledger.startedAt;
    if (isNew && isInCodeRepo(merge)) {
      postComment(
        merge,
        calls.length > 0 ? describeCost(calls, mutationFixes) : COUNTED_BEFORE,
      );
    }
    ledger.record(merge, calls);
  });
}

const directory = process.env.CLAUDE_PLUGIN_DATA;
if (!directory) throw new Error("CLAUDE_PLUGIN_DATA is not set.");
const event: StopEvent = JSON.parse(await text(process.stdin));
if (readFileSync(event.transcript_path, "utf8").includes("gh pr merge")) {
  await waitForEndOfResponse(event);
  await withLock(directory, () => postCosts(event.transcript_path, directory));
}
