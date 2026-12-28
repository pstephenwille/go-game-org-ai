export interface Tokens {
  input?: number;
  cacheRead?: number;
  shortCacheWrite?: number;
  longCacheWrite?: number;
  output?: number;
}

interface AssistantLine {
  id: string;
  at: string;
  model?: string;
  tokens?: Tokens;
  tools?: { id?: string; name: string; input: Record<string, unknown> }[];
  speed?: string;
}

export function describeUsage({
  input = 0,
  cacheRead = 0,
  shortCacheWrite = 0,
  longCacheWrite = 0,
  output = 0,
}: Tokens = {}) {
  return {
    input_tokens: input,
    cache_read_input_tokens: cacheRead,
    cache_creation_input_tokens: shortCacheWrite + longCacheWrite,
    cache_creation: {
      ephemeral_5m_input_tokens: shortCacheWrite,
      ephemeral_1h_input_tokens: longCacheWrite,
    },
    output_tokens: output,
    speed: "standard",
    inference_geo: "global",
  };
}

export function userLine(promptId: string, at: string) {
  return {
    type: "user",
    promptId,
    timestamp: at,
    message: { content: "A secret plan" },
  };
}

export function assistantLine({
  id,
  at,
  model = "claude-opus-5-6",
  tokens,
  tools = [],
  speed = "standard",
}: AssistantLine) {
  return {
    type: "assistant",
    timestamp: at,
    message: {
      id,
      model,
      usage: { ...describeUsage(tokens), speed },
      content: tools.map((tool) => ({ type: "tool_use", ...tool })),
    },
  };
}

export function resultLine(toolUseId: string, at: string, content = "") {
  return {
    type: "user",
    timestamp: at,
    message: {
      content: [{ type: "tool_result", tool_use_id: toolUseId, content }],
    },
  };
}

export function startedInBackgroundLine(toolUseId: string, at: string) {
  return {
    ...resultLine(toolUseId, at, "Command running in background"),
    toolUseResult: { backgroundTaskId: "background-1" },
  };
}

function describeEnd(toolUseId: string): string {
  return `<task-notification>\n<tool-use-id>${toolUseId}</tool-use-id>\n<status>completed</status>\n</task-notification>`;
}

/** How Claude Code records that a background command ended while the agent was working. */
export function endedWhileWorkingLine(toolUseId: string, at: string) {
  return {
    type: "attachment",
    timestamp: at,
    attachment: { type: "queued_command", prompt: describeEnd(toolUseId) },
  };
}

/** How Claude Code records that a background command ended after the agent had stopped. */
export function endedWhileStoppedLine(toolUseId: string, at: string) {
  return {
    type: "user",
    promptId: `end-of-${toolUseId}`,
    timestamp: at,
    message: { content: describeEnd(toolUseId) },
  };
}

export function bash(command: string) {
  return { name: "Bash", input: { command } };
}

export function asTranscript(lines: unknown[]): string {
  return lines.map((line) => `${JSON.stringify(line)}\n`).join("");
}
