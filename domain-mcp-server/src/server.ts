import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as zod from "zod";
import { checkWording } from "./check-wording.ts";
import { lookUpTerm } from "./look-up-term.ts";

const SERVER_VERSION = "1.0.0";
const repoDirectory = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const readOnly = { readOnlyHint: true, openWorldHint: false };

function asToolResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

const server = new McpServer({ name: "domain", version: SERVER_VERSION });

server.registerTool(
  "look_up_term",
  {
    description:
      "Look up what a domain term means, which words to avoid for it, and which bounded context owns it. Use before naming a domain concept.",
    inputSchema: { term: zod.string().min(1) },
    annotations: readOnly,
  },
  ({ term }) => asToolResult(lookUpTerm(repoDirectory, term)),
);

server.registerTool(
  "check_wording",
  {
    description:
      "Check names or sentences for words the domain avoids, and get the term to use instead. Findings are advice.",
    inputSchema: { text: zod.string().min(1) },
    annotations: readOnly,
  },
  ({ text }) => asToolResult(checkWording(repoDirectory, text)),
);

server.connect(new StdioServerTransport()).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
