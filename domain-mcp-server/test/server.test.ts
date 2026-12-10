import assert from "node:assert/strict";
import { globSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createConsumer } from "./sample-repo.ts";

const BUILT_SERVER = join(
  import.meta.dirname,
  "../../plugins/core/servers/domain.js",
);

function snapshot(directory: string): string[] {
  return globSync("**/*", { cwd: directory })
    .filter((path) => statSync(join(directory, path)).isFile())
    .sort()
    .map((path) => `${path}\n${readFileSync(join(directory, path), "utf8")}`);
}

test("the built server answers both lookups and leaves the repo unchanged", async (context) => {
  const repo = createConsumer(context);
  const before = snapshot(repo);
  const client = new Client({ name: "test", version: "1.0.0" });
  context.after(() => client.close());
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [BUILT_SERVER],
      env: { CLAUDE_PROJECT_DIR: repo },
    }),
  );

  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ["look_up_term", "check_wording"],
  );

  const definition = await client.callTool({
    name: "look_up_term",
    arguments: { term: "komi" },
  });
  assert.match(JSON.stringify(definition), /added to White's score/);

  const report = await client.callTool({
    name: "check_wording",
    arguments: { text: "sendInvitation" },
  });
  assert.match(JSON.stringify(report), /use Invite/);

  assert.deepEqual(snapshot(repo), before);
});
