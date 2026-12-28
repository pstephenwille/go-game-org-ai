// src/post-agent-cost-cli.ts
import { readFileSync as readFileSync3 } from "node:fs";
import { text } from "node:stream/consumers";
import { setTimeout as wait2 } from "node:timers/promises";

// src/list-prices.ts
var PRICES_READ_ON = "December 27, 2026";
var LIST_PRICES = {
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
  "claude-haiku-4-5": { input: 1, cacheRead: 0.1, output: 5 }
};
var LONG_PROMPT = {
  model: "claude-haiku-5-5",
  moreTokensThan: 1e5,
  prices: { input: 0.5, cacheRead: 0.05, output: 2.5 }
};
var SHORT_CACHE_WRITE_TIMES_INPUT = 1.25;
var LONG_CACHE_WRITE_TIMES_INPUT = 2;
var FAST_MODE_TIMES = 2;
var US_ONLY_TIMES = 1.1;

// src/cost.ts
var TOKENS_PER_PRICE = 1e6;
var DATE_OR_CONTEXT_SIZE = /-\d{8}$|\[1m\]$/g;
function countTokens(usage) {
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const longCacheWrite = usage.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  return {
    input: usage.input_tokens,
    shortCacheWrite: Math.max(0, cacheWrite - longCacheWrite),
    longCacheWrite,
    cacheRead: usage.cache_read_input_tokens ?? 0,
    output: usage.output_tokens
  };
}
function findPrices(model, tokens) {
  const name = model.replace(DATE_OR_CONTEXT_SIZE, "");
  const promptSize = tokens.input + tokens.shortCacheWrite + tokens.longCacheWrite + tokens.cacheRead;
  const isLongPrompt = name === LONG_PROMPT.model && promptSize > LONG_PROMPT.moreTokensThan;
  return isLongPrompt ? LONG_PROMPT.prices : LIST_PRICES[name];
}
function priceCall({ model, usage }) {
  const tokens = countTokens(usage);
  const prices = findPrices(model, tokens);
  if (!prices) return void 0;
  const standard = tokens.input * prices.input + tokens.shortCacheWrite * prices.input * SHORT_CACHE_WRITE_TIMES_INPUT + tokens.longCacheWrite * prices.input * LONG_CACHE_WRITE_TIMES_INPUT + tokens.cacheRead * prices.cacheRead + tokens.output * prices.output;
  const speedFactor = usage.speed === "fast" ? FAST_MODE_TIMES : 1;
  const placeFactor = usage.inference_geo === "us" ? US_ONLY_TIMES : 1;
  return standard * speedFactor * placeFactor / TOKENS_PER_PRICE;
}

// src/describe-cost.ts
var SMALLEST_SHOWN_DOLLARS = 0.01;
function describeDollars(dollars) {
  if (dollars === 0) return "$0";
  return dollars < SMALLEST_SHOWN_DOLLARS ? `less than $${SMALLEST_SHOWN_DOLLARS}` : `$${dollars.toFixed(2)}`;
}
function describeTotal(dollars) {
  const total = describeDollars(dollars);
  return dollars < SMALLEST_SHOWN_DOLLARS ? total : `about ${total}`;
}
function sumPrices(calls) {
  return calls.reduce((sum, call) => sum + (priceCall(call) ?? 0), 0);
}
function addTokens(calls) {
  const total = {
    input: 0,
    shortCacheWrite: 0,
    longCacheWrite: 0,
    cacheRead: 0,
    output: 0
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
function describeModel(model, calls) {
  const { input, shortCacheWrite, longCacheWrite, cacheRead, output } = addTokens(calls);
  const counts = [input, shortCacheWrite + longCacheWrite, cacheRead, output];
  const cells = counts.map((count) => count.toLocaleString("en-US"));
  return `| ${[model, ...cells].join(" | ")} |`;
}
var COUNTED_BEFORE = "Agent cost: counted with the pull request that the agent merged just before this one.";
var WHAT_MUTATION_FIXES_ARE = "Mutation fixes are the work from a mutation check that finds survivors until the check passes.";
function writeComment(dollars, dollarsForMutationFixes, calls, explanation) {
  const callsByModel = Map.groupBy(calls, ({ model }) => model);
  return `Agent cost: ${describeTotal(dollars)}, including ${describeDollars(dollarsForMutationFixes)} for mutation fixes

| Model | Input tokens | Cache writes | Cache reads | Output tokens |
|---|--:|--:|--:|--:|
${[...callsByModel].map(([model, modelCalls]) => describeModel(model, modelCalls)).join("\n")}

${explanation} ${WHAT_MUTATION_FIXES_ARE}`;
}
function describeCost(calls, mutationFixes) {
  const unpriced = new Set(
    calls.filter((call) => priceCall(call) === void 0).map(({ model }) => model)
  );
  const missing = unpriced.size > 0 ? ` The cost leaves out ${[...unpriced].join(" and ")}, whose price isn't known here.` : "";
  return writeComment(
    sumPrices(calls),
    sumPrices(mutationFixes),
    calls,
    `This is an estimate from the tokens in Claude Code's transcripts, at the API's list prices of ${PRICES_READ_ON}.${missing} It covers the work from the go-ahead to the merge, including subagents, and leaves out planning.`
  );
}

// src/github.ts
import { execFileSync } from "node:child_process";
var OWNER = "pstephenwille";
var CODE_REPOS = [
  "go-game-engine",
  "go-game-players",
  "go-game-gameplay",
  "go-game-fe",
  "go-game-help-bot"
];
var OTHER_REPOS = ["go-game-domain", "go-game-org-ai"];
var MOST_RECENT_PULL_REQUESTS = 100;
var CLOCK_DIFFERENCE_IN_MILLISECONDS = 5e3;
var LONGEST_WAIT_FOR_MERGE_IN_MILLISECONDS = 60 * 6e4;
var SELECTS_NO_PULL_REQUEST = /\bgh\s+pr\s+merge\s*(?:$|[-;&|\n$"'])/;
function runGh(...ghArguments) {
  return execFileSync("gh", ghArguments, { encoding: "utf8" });
}
function listMerged(repo) {
  return JSON.parse(
    runGh(
      "pr",
      "list",
      "--repo",
      `${OWNER}/${repo}`,
      "--state",
      "merged",
      "--limit",
      String(MOST_RECENT_PULL_REQUESTS),
      "--json",
      "number,url,headRefName,mergedAt,mergedBy"
    )
  );
}
function isDuring({ at, endedAt = at + LONGEST_WAIT_FOR_MERGE_IN_MILLISECONDS }, { mergedAt }) {
  const time = Date.parse(mergedAt);
  return at - CLOCK_DIFFERENCE_IN_MILLISECONDS <= time && time <= endedAt + CLOCK_DIFFERENCE_IN_MILLISECONDS;
}
function isMergedBy({ command, endedAt }, { number, url, headRefName }, sessionText) {
  const words = command.split(/[\s;&|"']+/);
  if (words.includes(headRefName) || words.includes(url)) return true;
  const cameUp = sessionText.includes(url) || sessionText.includes(headRefName);
  const mayStandForIt = endedAt !== void 0 && SELECTS_NO_PULL_REQUEST.test(command);
  return cameUp && (words.includes(String(number)) || mayStandForIt);
}
function findMergesOf({ mergeCommands, text: text2 }) {
  return [...CODE_REPOS, ...OTHER_REPOS].flatMap(listMerged).filter(({ mergedBy }) => !mergedBy?.is_bot).filter(
    (pullRequest) => mergeCommands.some(
      (command) => isDuring(command, pullRequest) && isMergedBy(command, pullRequest, text2)
    )
  ).map(({ url, mergedAt }) => ({ url, mergedAt: Date.parse(mergedAt) })).toSorted((one, other) => one.mergedAt - other.mergedAt);
}
function isInCodeRepo({ url }) {
  return CODE_REPOS.some((repo) => url.includes(`/${OWNER}/${repo}/pull/`));
}
function postComment({ url }, body) {
  runGh("pr", "comment", url, "--body", body);
}

// src/ledger.ts
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync
} from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
var LOCK_CHECK_IN_MILLISECONDS = 200;
var LONGEST_RUN_IN_MILLISECONDS = 12e4;
var Ledger = class {
  #file;
  #entries;
  constructor(directory2, now) {
    this.#file = join(directory2, "counted-work.jsonl");
    if (!existsSync(this.#file)) this.#append({ startedAt: now });
    this.#entries = readFileSync(this.#file, "utf8").split("\n").filter((line) => line !== "").map((line) => JSON.parse(line));
  }
  /** Pull requests that were merged before this computer started counting get no comment. */
  get startedAt() {
    return this.#entries[0]?.startedAt ?? 0;
  }
  get countedCallIds() {
    return new Set(this.#entries.flatMap(({ callIds = [] }) => callIds));
  }
  hasCounted({ url }) {
    return this.#entries.some(({ pullRequest }) => pullRequest === url);
  }
  record({ url }, calls) {
    this.#append({ pullRequest: url, callIds: calls.map(({ id }) => id) });
  }
  #append(entry) {
    appendFileSync(this.#file, `${JSON.stringify(entry)}
`);
  }
};
function tryToLock(lock) {
  try {
    mkdirSync(lock);
    return true;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    return false;
  }
}
function isLeftBehind(lock) {
  const age = Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
  return age > LONGEST_RUN_IN_MILLISECONDS;
}
async function withLock(directory2, run) {
  mkdirSync(directory2, { recursive: true });
  const lock = join(directory2, "lock");
  while (!tryToLock(lock)) {
    if (isLeftBehind(lock)) rmSync(lock, { recursive: true, force: true });
    else await wait(LOCK_CHECK_IN_MILLISECONDS);
  }
  try {
    run();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

// src/mutation-fixes.ts
var SURVIVORS = [
  /No test fails when these changes are made to the lines this branch changed:/g,
  /The tests ran out of time when these changes were made to the lines this branch changed/g,
  /Add a test that fails for each one\. Take what it expects from the spec/g
];
var JOB_NAME = "changed-mutants";
var LISTED_SURVIVOR = /- [^\s:]+\.\w+:\d+: (?:replace|delete) /g;
var PASSED = [
  /The tests catch every mutant (?:that was tried )?of the lines this branch changed/g,
  /mutants of the lines this branch changed, which are allowed:/g,
  /No source changed since /g,
  /\bchanged-mutants\b(?:\W|conclusion|state|bucket)+(?:pass|success)\b/gi
];
var SOURCE_CODE_OF_THE_CHECK = "${";
function findLastIndex(text2, patterns) {
  return Math.max(
    -1,
    ...patterns.flatMap(
      (pattern) => [...text2.matchAll(pattern)].map(({ index }) => index)
    )
  );
}
function readCheckOutcome(output) {
  if (output.includes(SOURCE_CODE_OF_THE_CHECK)) return void 0;
  const lastSurvivors = findLastIndex(
    output,
    output.includes(JOB_NAME) ? [...SURVIVORS, LISTED_SURVIVOR] : SURVIVORS
  );
  const lastPass = findLastIndex(output, PASSED);
  if (lastSurvivors === lastPass) return void 0;
  return lastSurvivors > lastPass ? "survivors" : "passed";
}
function isFixingMutants(at, checks, mergeTimes) {
  const lastCheck = checks.findLast((check) => check.at < at);
  if (lastCheck?.outcome !== "survivors") return false;
  return !mergeTimes.some(
    (mergedAt) => lastCheck.at <= mergedAt && mergedAt < at
  );
}

// src/session.ts
import { existsSync as existsSync2, globSync, readFileSync as readFileSync2 } from "node:fs";
import { basename, join as join2 } from "node:path";

// src/changes.ts
import { tmpdir } from "node:os";
var FILE_TOOLS = ["Edit", "Write", "NotebookEdit"];
var EDITOR_TOOLS = /^mcp__idea__(apply_patch|create_new_file|rename_refactoring)$/;
var COMMAND_START = String.raw`(?:^|[\n;&|(]|\bthen|\bdo|\belse)\s*(?:\w+=\S*\s+)*`;
var CHANGES_REPO = new RegExp(
  String.raw`${COMMAND_START}(?:git(?:\s+-[cC]\s+\S+)*\s+(?:commit|push|mv|rm|apply|cherry-pick|revert)\b|gh\s+pr\s+(?:create|merge)\b|(?:sed|perl)\s+(?:-\w+\s+)*-\w*i)`
);
var MERGES = new RegExp(String.raw`${COMMAND_START}gh\s+pr\s+merge\b`);
var WRITES_IN_SCRIPT = /\bopen\([^)]*,\s*["'][wa]["']|\.write_text\(|\bwriteFileSync\(/;
var HEREDOC_BODY = /(<<-?\s*["']?(\w+)["']?[^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g;
var QUOTED = /"(?:\\.|[^"\\])*"|'[^']*'/g;
var WRITTEN_FILES = /(?:(?<![0-9&=-])>>?|\btee\s+(?:-a\s+)?)\s*([^\s;&|)>]+)/g;
var OUTSIDE_REPOS = /^(?:\/dev\/|\/tmp\/|\$|~\/\.claude\/|&)|\/\.claude\//;
function belongsToRepo(file) {
  return !OUTSIDE_REPOS.test(file) && !file.startsWith(tmpdir());
}
function commandChangesCode(command) {
  if (WRITES_IN_SCRIPT.test(command)) return true;
  const withoutScripts = command.replace(HEREDOC_BODY, "$1");
  const withoutText = withoutScripts.replace(QUOTED, "''");
  return CHANGES_REPO.test(withoutText) || [...withoutText.matchAll(WRITTEN_FILES)].some(
    ([, file]) => belongsToRepo(file)
  );
}
function readCommand({ name, input }) {
  return name === "Bash" && typeof input.command === "string" ? input.command : void 0;
}
function changesCode(toolCall) {
  const { name, input } = toolCall;
  if (EDITOR_TOOLS.test(name)) return true;
  if (FILE_TOOLS.includes(name)) {
    return belongsToRepo(String(input.file_path ?? input.notebook_path ?? ""));
  }
  const command = readCommand(toolCall);
  return command !== void 0 && commandChangesCode(command);
}
function listMergeCommands(toolCall) {
  const command = readCommand(toolCall);
  return command !== void 0 && MERGES.test(command) ? [command] : [];
}

// src/session.ts
var NO_MODEL = "<synthetic>";
var MERGES_LATER = /\s--auto\b/;
var ENDED_IN_BACKGROUND = /<task-notification>[\s\S]*?<tool-use-id>([^<]+)<\/tool-use-id>[\s\S]*?<status>/g;
var TYPES_WITH_WORK = ["user", "assistant", "attachment"];
function parseLines(text2) {
  const complete = text2.slice(0, text2.lastIndexOf("\n") + 1);
  return complete.split("\n").filter((line) => line !== "").map((line) => JSON.parse(line)).filter(
    ({ type, timestamp }) => TYPES_WITH_WORK.includes(type) && timestamp
  );
}
function listToolCalls({ message }) {
  if (!message || typeof message.content === "string") return [];
  return message.content.filter(({ type }) => type === "tool_use");
}
function listEndedInBackground({
  message,
  attachment
}) {
  const text2 = attachment ? attachment.prompt : message?.content;
  if (typeof text2 !== "string") return [];
  return [...text2.matchAll(ENDED_IN_BACKGROUND)].map(
    ([, toolUseId]) => toolUseId
  );
}
function readText({ content = "" }) {
  return typeof content === "string" ? content : content.map(({ text: text2 = "" }) => text2).join("\n");
}
var SessionReader = class {
  #responses = [];
  #mergeCommands = [];
  #mutationChecks = [];
  #mergeCommandOfTool = /* @__PURE__ */ new Map();
  #callIds = /* @__PURE__ */ new Set();
  #responseOfTool = /* @__PURE__ */ new Map();
  #lastModel = NO_MODEL;
  readMainAgent(lines) {
    let promptId;
    let response;
    for (const line of lines) {
      const startsResponse = line.type === "user" && line.promptId !== void 0 && line.promptId !== promptId && !line.isCompactSummary;
      if (startsResponse || !response) {
        promptId = line.promptId ?? promptId;
        response = {
          startedAt: Date.parse(line.timestamp),
          changesCode: false,
          calls: []
        };
        this.#responses.push(response);
      }
      this.#readLine(line, response);
    }
  }
  /** A subagent's work belongs to the response that started it, even when it finishes later. */
  readSubagents(subagents) {
    let waiting = subagents;
    while (waiting.length > 0) {
      const ready = waiting.filter(
        ({ toolUseId = "" }) => this.#responseOfTool.has(toolUseId)
      );
      if (ready.length === 0) break;
      for (const { toolUseId = "", lines } of ready) {
        const response = this.#responseOfTool.get(toolUseId);
        if (response) for (const line of lines) this.#readLine(line, response);
      }
      waiting = waiting.filter((subagent) => !ready.includes(subagent));
    }
    for (const { lines } of waiting) {
      for (const line of lines) this.#readLineByTime(line);
    }
  }
  /** Summarizing a long conversation is logged without the model that did it. */
  readSideCalls(lines) {
    for (const line of lines) this.#readLineByTime(line);
  }
  getSession(text2) {
    return {
      responses: this.#responses,
      mergeCommands: this.#mergeCommands,
      mutationChecks: this.#mutationChecks.toSorted(
        (one, other) => one.at - other.at
      ),
      text: text2
    };
  }
  #readLineByTime(line) {
    const at = Date.parse(line.timestamp);
    const response = this.#responses.findLast(
      ({ startedAt }) => startedAt <= at
    );
    if (response) this.#readLine(line, response);
  }
  #readLine(line, response) {
    const at = Date.parse(line.timestamp);
    if (line.type === "assistant" && line.message) {
      const { id, model, usage } = line.message;
      if (model !== NO_MODEL) this.#lastModel = model;
      this.#addCall(response, { id, at, model, usage });
    }
    const sideCall = line.attachment?.came;
    if (line.attachment?.type === "model_call" && sideCall?.requestId) {
      this.#addCall(response, {
        id: sideCall.requestId,
        at,
        model: this.#lastModel,
        usage: sideCall.usage
      });
    }
    for (const toolCall of listToolCalls(line)) {
      this.#responseOfTool.set(toolCall.id ?? "", response);
      if (changesCode(toolCall)) response.changesCode = true;
      for (const command of listMergeCommands(toolCall)) {
        const mergeCommand = { at, command };
        this.#mergeCommands.push(mergeCommand);
        this.#mergeCommandOfTool.set(toolCall.id ?? "", mergeCommand);
      }
    }
    this.#readEndOfMerge(line, at);
    this.#readMutationChecks(line, at);
  }
  #readMutationChecks({ message }, at) {
    if (!message || typeof message.content === "string") return;
    for (const block of message.content) {
      if (block.type !== "tool_result") continue;
      const outcome = readCheckOutcome(readText(block));
      if (outcome) this.#mutationChecks.push({ at, outcome });
    }
  }
  #readEndOfMerge(line, at) {
    for (const toolUseId of listEndedInBackground(line)) {
      this.#endMerge(toolUseId, at);
    }
    const { message, toolUseResult } = line;
    if (!message || typeof message.content === "string") return;
    const isInBackground = typeof toolUseResult === "object" && toolUseResult.backgroundTaskId;
    if (isInBackground) return;
    for (const { type, tool_use_id = "" } of message.content) {
      if (type === "tool_result") this.#endMerge(tool_use_id, at);
    }
  }
  #endMerge(toolUseId, at) {
    const mergeCommand = this.#mergeCommandOfTool.get(toolUseId);
    if (!mergeCommand || MERGES_LATER.test(mergeCommand.command)) return;
    mergeCommand.endedAt = at;
  }
  /** Claude Code writes one line for each block of a reply, all with the usage of the whole reply. */
  #addCall(response, call) {
    if (!call.usage || call.model === NO_MODEL) return;
    if (this.#callIds.has(call.id)) return;
    this.#callIds.add(call.id);
    response.calls.push({ ...call, usage: call.usage });
  }
};
function readSubagent(transcript) {
  const description = transcript.replace(/\.jsonl$/, ".meta.json");
  const { toolUseId } = existsSync2(description) ? JSON.parse(readFileSync2(description, "utf8")) : {};
  return { toolUseId, lines: parseLines(readFileSync2(transcript, "utf8")) };
}
function readSession(transcript) {
  const folder = join2(transcript.replace(/\.jsonl$/, ""), "subagents");
  const reader = new SessionReader();
  const text2 = readFileSync2(transcript, "utf8");
  reader.readMainAgent(parseLines(text2));
  reader.readSubagents(
    globSync("**/agent-*.jsonl", { cwd: folder }).map(
      (file) => readSubagent(join2(folder, file))
    )
  );
  for (const file of globSync("model-calls/*", { cwd: folder })) {
    if (!basename(file).includes(".jsonl")) continue;
    reader.readSideCalls(parseLines(readFileSync2(join2(folder, file), "utf8")));
  }
  return reader.getSession(text2);
}

// src/split.ts
function splitBetweenMerges(responses, merges, countedCallIds) {
  const callsOfMerges = merges.map(() => []);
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

// src/post-agent-cost-cli.ts
var TRANSCRIPT_CHECK_IN_MILLISECONDS = 250;
var LONGEST_WAIT_IN_MILLISECONDS = 1e4;
async function waitForEndOfResponse({
  transcript_path,
  last_assistant_message
}) {
  if (!last_assistant_message) return;
  const ending = JSON.stringify(last_assistant_message).slice(1, -1);
  const deadline = Date.now() + LONGEST_WAIT_IN_MILLISECONDS;
  while (!readFileSync3(transcript_path, "utf8").includes(ending) && Date.now() < deadline) {
    await wait2(TRANSCRIPT_CHECK_IN_MILLISECONDS);
  }
}
function postCosts(transcript, directory2) {
  const session = readSession(transcript);
  const startOfResponse = session.responses.at(-1)?.startedAt ?? Date.now();
  const ledger = new Ledger(directory2, startOfResponse);
  const allMerges = findMergesOf(session);
  const mergeTimes = allMerges.map(({ mergedAt }) => mergedAt);
  const merges = allMerges.filter((merge) => !ledger.hasCounted(merge));
  const callsOfMerges = splitBetweenMerges(
    session.responses,
    merges,
    ledger.countedCallIds
  );
  merges.forEach((merge, index) => {
    const calls = callsOfMerges[index];
    const mutationFixes = calls.filter(
      ({ at }) => isFixingMutants(at, session.mutationChecks, mergeTimes)
    );
    const isNew = merge.mergedAt >= ledger.startedAt;
    if (isNew && isInCodeRepo(merge)) {
      postComment(
        merge,
        calls.length > 0 ? describeCost(calls, mutationFixes) : COUNTED_BEFORE
      );
    }
    ledger.record(merge, calls);
  });
}
var directory = process.env.CLAUDE_PLUGIN_DATA;
if (!directory) throw new Error("CLAUDE_PLUGIN_DATA is not set.");
var event = JSON.parse(await text(process.stdin));
if (readFileSync3(event.transcript_path, "utf8").includes("gh pr merge")) {
  await waitForEndOfResponse(event);
  await withLock(directory, () => postCosts(event.transcript_path, directory));
}
