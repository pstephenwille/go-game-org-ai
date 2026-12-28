import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { describe, test } from "node:test";
import {
  assistantLine,
  asTranscript,
  bash,
  describeUsage,
  endedWhileStoppedLine,
  endedWhileWorkingLine,
  resultLine,
  startedInBackgroundLine,
  userLine,
} from "./transcript-lines.ts";

const HOOK = join(import.meta.dirname, "../src/post-agent-cost-cli.ts");
const FAKE_GH = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require("node:fs");
const [, command, ...rest] = process.argv.slice(2);
if (command === "list") {
  const repo = rest[rest.indexOf("--repo") + 1];
  const merged = JSON.parse(readFileSync(process.env.FAKE_MERGED, "utf8"));
  console.log(JSON.stringify(merged.filter(({ url }) => url.includes(repo + "/"))));
} else {
  appendFileSync(process.env.FAKE_COMMENTS, JSON.stringify({ url: rest[0], body: rest[2] }) + "\\n");
}
`;
const ENGINE = "https://github.com/pstephenwille/go-game-engine/pull/";
const DOMAIN = "https://github.com/pstephenwille/go-game-domain/pull/";
const FIFTY_CENTS = { output: 25_000 };

function at(minute: number): string {
  return new Date(Date.UTC(2027, 0, 1, 10, minute)).toISOString();
}

/** One session on a computer that starts counting at the first minute. */
class FakeSession {
  readonly #folder = mkdtempSync(join(tmpdir(), "agent-cost-"));
  readonly #transcript = join(this.#folder, "session.jsonl");
  readonly #comments = join(this.#folder, "comments.jsonl");
  readonly #merged: object[] = [];
  readonly #lines: object[] = [];

  constructor(countingSince = 0) {
    const gh = join(this.#folder, "gh");
    writeFileSync(gh, FAKE_GH);
    chmodSync(gh, 0o755);
    mkdirSync(join(this.#folder, "data"));
    writeFileSync(
      join(this.#folder, "data/counted-work.jsonl"),
      `${JSON.stringify({ startedAt: Date.parse(at(countingSince)) })}\n`,
    );
  }

  respond(minute: number, command: string, tokens = FIFTY_CENTS): this {
    const id = `message-${this.#lines.length}`;
    this.#lines.push(
      userLine(`prompt-${minute}`, at(minute)),
      assistantLine({ id, at: at(minute), tokens, tools: [bash(command)] }),
    );
    return this;
  }

  /** GitHub records the merge in the same minute as the command. */
  merge(minute: number, url: string, tokens = FIFTY_CENTS): this {
    const number = Number(url.split("/").at(-1));
    this.respond(minute, `gh pr merge ${number} --squash`, tokens);
    this.#lines.push({ type: "pr-link", timestamp: at(minute), prUrl: url });
    this.mergeElsewhere(minute, url);
    return this;
  }

  mergeElsewhere(
    minute: number,
    url: string,
    headRefName = `branch-${url.split("/").at(-1)}`,
    isBot = false,
  ): this {
    this.#merged.push({
      number: Number(url.split("/").at(-1)),
      url,
      headRefName,
      mergedBy: { is_bot: isBot },
      mergedAt: at(minute),
    });
    return this;
  }

  add(line: object): this {
    this.#lines.push(line);
    return this;
  }

  addSubagentFile(name: string, content: string): this {
    const file = join(this.#folder, "session/subagents", name);
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, content);
    return this;
  }

  stop(): this {
    writeFileSync(this.#transcript, asTranscript(this.#lines));
    writeFileSync(
      join(this.#folder, "merged.json"),
      JSON.stringify(this.#merged),
    );
    const { status, stderr } = spawnSync("node", [HOOK], {
      encoding: "utf8",
      input: JSON.stringify({ transcript_path: this.#transcript }),
      env: {
        ...process.env,
        PATH: `${this.#folder}${delimiter}${process.env.PATH}`,
        CLAUDE_PLUGIN_DATA: join(this.#folder, "data"),
        FAKE_MERGED: join(this.#folder, "merged.json"),
        FAKE_COMMENTS: this.#comments,
      },
    });
    assert.equal(status, 0, stderr);
    return this;
  }

  listComments(): { url: string; body: string }[] {
    if (!existsSync(this.#comments)) return [];
    return readFileSync(this.#comments, "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  }

  listCosts(): string[] {
    return this.listComments().map(
      ({ url, body }) =>
        `${url.split("/").slice(-3).join("/")} ${body.split("\n")[0]}`,
    );
  }
}

describe("After an agent merges a pull request in a code repo", () => {
  test("a comment on it says about how much the agent cost to build it", () => {
    const session = new FakeSession()
      .respond(1, "git commit -m work")
      .merge(5, `${ENGINE}7`)
      .stop();

    assert.deepEqual(session.listCosts(), [
      "go-game-engine/pull/7 Agent cost: about $1.00, including $0 for mutation fixes",
    ]);
  });

  test("the comment says that it is an estimate at list prices, and holds nothing from the conversation", () => {
    const [{ body }] = new FakeSession()
      .respond(1, "git commit -m confidential")
      .merge(5, `${ENGINE}7`)
      .stop()
      .listComments();

    assert.match(body, /estimate from the tokens .* at the API's list prices/);
    assert.match(body, /\| claude-opus-5-6 \| 0 \| 0 \| 0 \| 50,000 \|/);
    assert.doesNotMatch(body, /confidential|secret plan/);
  });

  test("planning isn't in the cost", () => {
    const session = new FakeSession()
      .respond(1, "git log")
      .merge(5, `${ENGINE}7`)
      .stop();

    assert.deepEqual(session.listCosts(), [
      "go-game-engine/pull/7 Agent cost: about $0.50, including $0 for mutation fixes",
    ]);
  });

  test("it isn't posted again when the agent stops again", () => {
    const session = new FakeSession().merge(5, `${ENGINE}7`).stop().stop();

    assert.equal(session.listComments().length, 1);
  });

  test("the next pull request starts from nothing", () => {
    const session = new FakeSession()
      .merge(5, `${ENGINE}7`)
      .stop()
      .respond(10, "git commit -m next")
      .merge(12, `${ENGINE}8`)
      .stop();

    assert.deepEqual(session.listCosts(), [
      "go-game-engine/pull/7 Agent cost: about $0.50, including $0 for mutation fixes",
      "go-game-engine/pull/8 Agent cost: about $1.00, including $0 for mutation fixes",
    ]);
  });

  test("each reply counts once, although Claude Code writes a line for each block of it", () => {
    const line = assistantLine({
      id: "one-reply",
      at: at(1),
      tokens: FIFTY_CENTS,
      tools: [bash("git commit -m work")],
    });
    const session = new FakeSession()
      .add(userLine("prompt-1", at(1)))
      .add(line)
      .add(line)
      .merge(5, `${ENGINE}7`)
      .stop();

    assert.deepEqual(session.listCosts(), [
      "go-game-engine/pull/7 Agent cost: about $1.00, including $0 for mutation fixes",
    ]);
  });
});

describe("The cost of a pull request says how much of it went to mutation fixes", () => {
  const survivors =
    "No test fails when these changes are made to the lines this branch changed:\n- src/scoring.rs:12: replace > with >=";
  const passed =
    "The tests catch every mutant that was tried of the lines this branch changed.";

  test("from the check that found survivors until it passed", () => {
    const session = new FakeSession()
      .respond(1, "git commit -m work")
      .add(resultLine("check-1", at(2), survivors))
      .respond(3, "git commit -m fix")
      .add(resultLine("check-2", at(4), passed))
      .merge(5, `${ENGINE}7`)
      .stop();

    assert.deepEqual(session.listCosts(), [
      "go-game-engine/pull/7 Agent cost: about $1.50, including $0.50 for mutation fixes",
    ]);
  });

  test("and leaves the fixes of one pull request out of the next", () => {
    const session = new FakeSession()
      .add(userLine("prompt-1", at(1)))
      .add(resultLine("check-1", at(2), survivors))
      .merge(5, `${ENGINE}7`)
      .stop()
      .merge(10, `${ENGINE}8`)
      .stop();

    assert.deepEqual(session.listCosts(), [
      "go-game-engine/pull/7 Agent cost: about $0.50, including $0.50 for mutation fixes",
      "go-game-engine/pull/8 Agent cost: about $0.50, including $0 for mutation fixes",
    ]);
  });
});

describe("The cost of a pull request also covers", () => {
  function sessionWithSubagent(file: string, content: string): FakeSession {
    return new FakeSession()
      .add(userLine("prompt-1", at(1)))
      .add(
        assistantLine({
          id: "starts-subagent",
          at: at(1),
          tools: [{ id: "tool-1", name: "Agent", input: {} }],
        }),
      )
      .addSubagentFile(file, content)
      .merge(5, `${ENGINE}7`);
  }

  test("a subagent on another model, and its changes make the response count", () => {
    const work = assistantLine({
      id: "subagent-reply",
      at: at(2),
      model: "claude-haiku-4-5",
      tokens: { output: 100_000 },
      tools: [bash("git commit -m work")],
    });
    const session = sessionWithSubagent("agent-a.jsonl", asTranscript([work]))
      .addSubagentFile("agent-a.meta.json", '{ "toolUseId": "tool-1" }')
      .stop();

    assert.deepEqual(session.listCosts(), [
      "go-game-engine/pull/7 Agent cost: about $1.00, including $0 for mutation fixes",
    ]);
    assert.match(session.listComments()[0].body, /claude-haiku-4-5/);
  });

  test("summarizing a long conversation", () => {
    const summary = {
      type: "attachment",
      timestamp: at(5),
      attachment: {
        type: "model_call",
        came: { requestId: "request-1", usage: describeUsage(FIFTY_CENTS) },
      },
    };
    const session = new FakeSession()
      .merge(5, `${ENGINE}7`)
      .addSubagentFile(
        "model-calls/calls.jsonl.record",
        asTranscript([summary]),
      )
      .stop();

    assert.deepEqual(session.listCosts(), [
      "go-game-engine/pull/7 Agent cost: about $1.00, including $0 for mutation fixes",
    ]);
  });
});

test("Claude Code's raw copy of a merge's result doesn't hide the merge", () => {
  const merge = assistantLine({
    id: "merges",
    at: at(5),
    tokens: FIFTY_CENTS,
    tools: [{ id: "tool-1", ...bash("gh pr merge 7 --squash") }],
  });
  const result = resultLine("tool-1", at(6));
  const session = new FakeSession()
    .add(userLine("prompt-1", at(5)))
    .add(merge)
    .add(result)
    .add({ type: "api-request-blob", message: result.message })
    .add({ type: "pr-link", timestamp: at(6), prUrl: `${ENGINE}7` })
    .mergeElsewhere(5, `${ENGINE}7`)
    .stop();

  assert.deepEqual(session.listCosts(), [
    "go-game-engine/pull/7 Agent cost: about $0.50, including $0 for mutation fixes",
  ]);
});

test("Of two pull requests merged with no work in between, the second says that its cost is with the first", () => {
  const session = new FakeSession()
    .add(userLine("prompt-1", at(5)))
    .add(
      assistantLine({
        id: "merges",
        at: at(5),
        tokens: FIFTY_CENTS,
        tools: [bash("gh pr merge 7; gh pr merge 8")],
      }),
    )
    .add({ type: "pr-link", timestamp: at(5), prUrl: `${ENGINE}7` })
    .add({ type: "pr-link", timestamp: at(5), prUrl: `${ENGINE}8` })
    .mergeElsewhere(6, `${ENGINE}7`)
    .mergeElsewhere(7, `${ENGINE}8`)
    .stop();

  assert.deepEqual(session.listCosts(), [
    "go-game-engine/pull/7 Agent cost: about $0.50, including $0 for mutation fixes",
    "go-game-engine/pull/8 Agent cost: counted with the pull request that the agent merged just before this one.",
  ]);
});

describe("When a merge command that names its pull request by a variable runs in the background", () => {
  const MERGE_TOOL = "tool-1";

  function sessionMergingInBackground(): FakeSession {
    return new FakeSession()
      .add(userLine("prompt-1", at(1)))
      .add(
        assistantLine({
          id: "merges",
          at: at(1),
          tokens: FIFTY_CENTS,
          tools: [{ id: MERGE_TOOL, ...bash("gh pr merge $number --squash") }],
        }),
      )
      .add(startedInBackgroundLine(MERGE_TOOL, at(1)))
      .add({ type: "pr-link", timestamp: at(1), prUrl: `${ENGINE}7` });
  }

  for (const [when, endedLine] of [
    ["while the agent is working", endedWhileWorkingLine],
    ["after the agent stopped", endedWhileStoppedLine],
  ] as const) {
    test(`the pull request it merged gets its cost once the command ends ${when}`, () => {
      const session = sessionMergingInBackground()
        .mergeElsewhere(20, `${ENGINE}7`)
        .add(endedLine(MERGE_TOOL, at(21)))
        .stop();

      assert.deepEqual(session.listCosts(), [
        "go-game-engine/pull/7 Agent cost: about $0.50, including $0 for mutation fixes",
      ]);
    });
  }

  test("a pull request that another session merges after the command ended gets no comment, even if this session has read about it", () => {
    const session = sessionMergingInBackground()
      .add(endedWhileWorkingLine(MERGE_TOOL, at(3)))
      .mergeElsewhere(20, `${ENGINE}7`)
      .stop();

    assert.deepEqual(session.listComments(), []);
  });

  test("no pull request gets a comment until the command ends, because another session may have merged it", () => {
    const session = sessionMergingInBackground()
      .mergeElsewhere(20, `${ENGINE}7`)
      .stop();
    assert.deepEqual(session.listComments(), []);

    session.add(endedWhileStoppedLine(MERGE_TOOL, at(21))).stop();

    assert.equal(session.listComments().length, 1);
  });
});

test("A merge command in the background that names its pull request posts the cost before the command ends", () => {
  const session = new FakeSession()
    .add(userLine("prompt-1", at(1)))
    .add(
      assistantLine({
        id: "merges",
        at: at(1),
        tokens: FIFTY_CENTS,
        tools: [{ id: "tool-1", ...bash("gh pr merge replay --squash") }],
      }),
    )
    .add(startedInBackgroundLine("tool-1", at(1)))
    .mergeElsewhere(20, `${ENGINE}7`, "replay")
    .stop();

  assert.deepEqual(session.listCosts(), [
    "go-game-engine/pull/7 Agent cost: about $0.50, including $0 for mutation fixes",
  ]);
});

describe("No comment is posted", () => {
  test("on a pull request of another repo, whose work doesn't count toward the next one either", () => {
    const session = new FakeSession()
      .merge(5, `${DOMAIN}3`)
      .merge(10, `${ENGINE}7`)
      .stop();

    assert.deepEqual(session.listCosts(), [
      "go-game-engine/pull/7 Agent cost: about $0.50, including $0 for mutation fixes",
    ]);
  });

  test("on a pull request that another session merged", () => {
    const session = new FakeSession()
      .merge(5, `${ENGINE}7`)
      .mergeElsewhere(6, `${ENGINE}8`)
      .stop();

    assert.equal(session.listComments().length, 1);
  });

  test("on a pull request that another session merged after this one's command ended", () => {
    const branch = "replay";
    const command = `gh pr merge ${branch}`;
    const session = new FakeSession()
      .add(userLine("prompt-1", at(1)))
      .add(
        assistantLine({
          id: "merges",
          at: at(1),
          tokens: FIFTY_CENTS,
          tools: [{ id: "tool-1", ...bash(command) }],
        }),
      )
      .add(resultLine("tool-1", at(2)))
      .mergeElsewhere(20, `${ENGINE}8`, branch)
      .stop();

    assert.deepEqual(session.listComments(), []);
  });

  test("on an upgrade that the repo merged itself while the agent was merging", () => {
    const branch = "upgrade-shared-packages";
    const session = new FakeSession()
      .respond(5, `gh pr merge ${branch} --squash`)
      .mergeElsewhere(5, `${ENGINE}8`, branch, true)
      .stop();

    assert.deepEqual(session.listComments(), []);
  });

  test("on a pull request merged before the computer started counting", () => {
    const session = new FakeSession(8)
      .merge(5, `${ENGINE}7`)
      .merge(10, `${ENGINE}8`)
      .stop();

    assert.deepEqual(session.listCosts(), [
      "go-game-engine/pull/8 Agent cost: about $0.50, including $0 for mutation fixes",
    ]);
  });
});

test("A model without a known price is named as left out of the cost", () => {
  const [{ body }] = new FakeSession()
    .add(userLine("prompt-1", at(1)))
    .add(
      assistantLine({
        id: "new-model",
        at: at(1),
        model: "claude-opus-9",
        tokens: FIFTY_CENTS,
        tools: [bash("git commit -m work")],
      }),
    )
    .merge(5, `${ENGINE}7`)
    .stop()
    .listComments();

  assert.match(body, /Agent cost: about \$0\.50/);
  assert.match(body, /leaves out claude-opus-9/);
});
