import { existsSync, globSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { changesCode, listMergeCommands, type ToolCall } from "./changes.ts";
import { type MutationCheck, readCheckOutcome } from "./mutation-fixes.ts";

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_creation?: { ephemeral_1h_input_tokens?: number } | null;
  speed?: string | null;
  inference_geo?: string | null;
}

export interface ModelCall {
  id: string;
  /** In milliseconds, as Date.now() counts them. */
  at: number;
  model: string;
  usage: TokenUsage;
}

/** Everything an agent does after one message, until it stops. */
export interface AgentResponse {
  startedAt: number;
  changesCode: boolean;
  calls: ModelCall[];
}

export interface MergeCommand {
  at: number;
  command: string;
  /** Not known while the command runs, or when it asked GitHub to merge later. */
  endedAt?: number;
}

export interface Session {
  responses: AgentResponse[];
  mergeCommands: MergeCommand[];
  /** In the order in which the agents saw them. */
  mutationChecks: MutationCheck[];
  /** Everything that was said and done, to look up whether a pull request came up. */
  text: string;
}

interface ToolResult {
  tool_use_id?: string;
  content?: string | { text?: string }[];
}

interface TranscriptLine {
  type: string;
  timestamp: string;
  promptId?: string;
  isCompactSummary?: boolean;
  message?: {
    id: string;
    model: string;
    usage?: TokenUsage;
    content: string | ({ type: string } & ToolResult & ToolCall)[];
  };
  toolUseResult?: { backgroundTaskId?: string } | string;
  attachment?: {
    type: string;
    came?: { requestId?: string; usage?: TokenUsage };
    prompt?: unknown;
  };
}

interface Subagent {
  toolUseId?: string;
  lines: TranscriptLine[];
}

/** Claude Code's own entries for errors and interruptions, which cost nothing. */
const NO_MODEL = "<synthetic>";
const MERGES_LATER = /\s--auto\b/;
const ENDED_IN_BACKGROUND =
  /<task-notification>[\s\S]*?<tool-use-id>([^<]+)<\/tool-use-id>[\s\S]*?<status>/g;

/** The other types include raw copies of the same messages, without a time. */
const TYPES_WITH_WORK = ["user", "assistant", "attachment"];

/** Claude Code may still be writing the last line. */
function parseLines(text: string): TranscriptLine[] {
  const complete = text.slice(0, text.lastIndexOf("\n") + 1);
  return complete
    .split("\n")
    .filter((line) => line !== "")
    .map((line): TranscriptLine => JSON.parse(line))
    .filter(
      ({ type, timestamp }) => TYPES_WITH_WORK.includes(type) && timestamp,
    );
}

function listToolCalls({ message }: TranscriptLine): ToolCall[] {
  if (!message || typeof message.content === "string") return [];
  return message.content.filter(({ type }) => type === "tool_use");
}

/** Claude Code says that a background command ended in a message or, while the agent works, in an attachment. */
function listEndedInBackground({
  message,
  attachment,
}: TranscriptLine): string[] {
  const text = attachment ? attachment.prompt : message?.content;
  if (typeof text !== "string") return [];
  return [...text.matchAll(ENDED_IN_BACKGROUND)].map(
    ([, toolUseId]) => toolUseId,
  );
}

function readText({ content = "" }: ToolResult): string {
  return typeof content === "string"
    ? content
    : content.map(({ text = "" }) => text).join("\n");
}

class SessionReader {
  readonly #responses: AgentResponse[] = [];
  readonly #mergeCommands: MergeCommand[] = [];
  readonly #mutationChecks: MutationCheck[] = [];
  readonly #mergeCommandOfTool = new Map<string, MergeCommand>();
  readonly #callIds = new Set<string>();
  readonly #responseOfTool = new Map<string, AgentResponse>();
  #lastModel = NO_MODEL;

  readMainAgent(lines: TranscriptLine[]): void {
    let promptId: string | undefined;
    let response: AgentResponse | undefined;
    for (const line of lines) {
      const startsResponse =
        line.type === "user" &&
        line.promptId !== undefined &&
        line.promptId !== promptId &&
        !line.isCompactSummary;
      if (startsResponse || !response) {
        promptId = line.promptId ?? promptId;
        response = {
          startedAt: Date.parse(line.timestamp),
          changesCode: false,
          calls: [],
        };
        this.#responses.push(response);
      }
      this.#readLine(line, response);
    }
  }

  /** A subagent's work belongs to the response that started it, even when it finishes later. */
  readSubagents(subagents: Subagent[]): void {
    let waiting = subagents;
    while (waiting.length > 0) {
      const ready = waiting.filter(({ toolUseId = "" }) =>
        this.#responseOfTool.has(toolUseId),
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
  readSideCalls(lines: TranscriptLine[]): void {
    for (const line of lines) this.#readLineByTime(line);
  }

  getSession(text: string): Session {
    return {
      responses: this.#responses,
      mergeCommands: this.#mergeCommands,
      mutationChecks: this.#mutationChecks.toSorted(
        (one, other) => one.at - other.at,
      ),
      text,
    };
  }

  #readLineByTime(line: TranscriptLine): void {
    const at = Date.parse(line.timestamp);
    const response = this.#responses.findLast(
      ({ startedAt }) => startedAt <= at,
    );
    if (response) this.#readLine(line, response);
  }

  #readLine(line: TranscriptLine, response: AgentResponse): void {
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
        usage: sideCall.usage,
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

  #readMutationChecks({ message }: TranscriptLine, at: number): void {
    if (!message || typeof message.content === "string") return;
    for (const block of message.content) {
      if (block.type !== "tool_result") continue;
      const outcome = readCheckOutcome(readText(block));
      if (outcome) this.#mutationChecks.push({ at, outcome });
    }
  }

  #readEndOfMerge(line: TranscriptLine, at: number) {
    for (const toolUseId of listEndedInBackground(line)) {
      this.#endMerge(toolUseId, at);
    }
    const { message, toolUseResult } = line;
    if (!message || typeof message.content === "string") return;
    const isInBackground =
      typeof toolUseResult === "object" && toolUseResult.backgroundTaskId;
    if (isInBackground) return;
    for (const { type, tool_use_id = "" } of message.content) {
      if (type === "tool_result") this.#endMerge(tool_use_id, at);
    }
  }

  #endMerge(toolUseId: string, at: number): void {
    const mergeCommand = this.#mergeCommandOfTool.get(toolUseId);
    if (!mergeCommand || MERGES_LATER.test(mergeCommand.command)) return;
    mergeCommand.endedAt = at;
  }

  /** Claude Code writes one line for each block of a reply, all with the usage of the whole reply. */
  #addCall(
    response: AgentResponse,
    call: Omit<ModelCall, "usage"> & { usage?: TokenUsage },
  ): void {
    if (!call.usage || call.model === NO_MODEL) return;
    if (this.#callIds.has(call.id)) return;
    this.#callIds.add(call.id);
    response.calls.push({ ...call, usage: call.usage });
  }
}

function readSubagent(transcript: string): Subagent {
  const description = transcript.replace(/\.jsonl$/, ".meta.json");
  const { toolUseId } = existsSync(description)
    ? JSON.parse(readFileSync(description, "utf8"))
    : {};
  return { toolUseId, lines: parseLines(readFileSync(transcript, "utf8")) };
}

export function readSession(transcript: string): Session {
  const folder = join(transcript.replace(/\.jsonl$/, ""), "subagents");
  const reader = new SessionReader();
  const text = readFileSync(transcript, "utf8");
  reader.readMainAgent(parseLines(text));
  reader.readSubagents(
    globSync("**/agent-*.jsonl", { cwd: folder }).map((file) =>
      readSubagent(join(folder, file)),
    ),
  );
  for (const file of globSync("model-calls/*", { cwd: folder })) {
    if (!basename(file).includes(".jsonl")) continue;
    reader.readSideCalls(parseLines(readFileSync(join(folder, file), "utf8")));
  }
  return reader.getSession(text);
}
