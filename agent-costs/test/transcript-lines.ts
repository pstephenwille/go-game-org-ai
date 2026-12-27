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

export function bash(command: string) {
  return { name: "Bash", input: { command } };
}

export function asTranscript(lines: unknown[]): string {
  return lines.map((line) => `${JSON.stringify(line)}\n`).join("");
}
