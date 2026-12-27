import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { globSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  type AgentReport,
  describeFailedRun,
  REPORT_SCHEMA,
  readAgentReport,
} from "./agent-report.ts";
import { needsStryker } from "./needs-stryker.ts";
import { writeRepairPrompt } from "./repair-prompt.ts";
import type { RepairAgent, RepairRequest } from "./repair-upgrade.ts";

const CLAUDE_CODE = "@anthropic-ai/claude-code@2.1.358";
export const MODEL = "claude-opus-5-6";
const SPENDING_LIMIT_IN_DOLLARS = 5;
const TIME_LIMIT_IN_MINUTES = 20;
const COMMAND_TIME_LIMIT_IN_MINUTES = 10;
const MILLISECONDS_PER_MINUTE = 60_000;
const ORG_PLUGIN = join(import.meta.dirname, "../../plugins/core");
const MUTATION_CHECKS = join(import.meta.dirname, "../../mutation-checks");
const ALLOWED_TOOLS = [
  "Bash",
  "Read",
  "Edit",
  "Write",
  "Glob",
  "Grep",
  "mcp__plugin_core_domain__look_up_term",
  "mcp__plugin_core_domain__check_wording",
];

/** The agent's code reaches the main branch only through the checks, so it gets no GitHub access. */
function buildAgentEnvironment(claudeApiKey: string): NodeJS.ProcessEnv {
  const {
    GH_TOKEN,
    GITHUB_TOKEN,
    REPAIR_AGENT_API_KEY,
    GITHUB_ENV,
    GITHUB_PATH,
    ...environment
  } = process.env;
  return {
    ...environment,
    NODE_AUTH_TOKEN: "none",
    ANTHROPIC_API_KEY: claudeApiKey,
    CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1",
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    BASH_DEFAULT_TIMEOUT_MS: String(
      COMMAND_TIME_LIMIT_IN_MINUTES * MILLISECONDS_PER_MINUTE,
    ),
  };
}

/** Claude Code hides the API key from commands by running them in a sandbox that needs these. */
function installSandbox() {
  execFileSync(
    "sudo",
    ["apt-get", "install", "--yes", "--quiet", "bubblewrap", "socat"],
    { stdio: "inherit" },
  );
  execFileSync("bwrap", ["--ro-bind", "/", "/", "--unshare-pid", "true"], {
    stdio: "inherit",
  });
}

/** The agent works in a sandbox, so what its checks need outside the repo is installed first. */
function installStryker() {
  execFileSync("npm", ["ci", "--omit=dev", "--no-audit", "--no-fund"], {
    cwd: MUTATION_CHECKS,
    stdio: "inherit",
  });
}

/** Claude Code exits with an error when it hits a limit, but still prints its report. */
function readFailedRun(error: unknown): AgentReport {
  const { code, stdout } = error as { code?: string; stdout?: string };
  if (code === "ETIMEDOUT") {
    return describeFailedRun(
      `It ran out of time after ${TIME_LIMIT_IN_MINUTES} minutes.`,
    );
  }
  if (stdout) return readAgentReport(stdout);
  throw error;
}

function findTranscript(sessionId: string): string | undefined {
  const folder = process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude");
  const [file] = globSync(`projects/*/${sessionId}.jsonl`, { cwd: folder });
  return file && join(folder, file);
}

export class ClaudeRepairAgent implements RepairAgent {
  readonly #claudeApiKey: string;
  readonly #mainBranch: string;

  constructor(claudeApiKey: string, mainBranch: string) {
    this.#claudeApiKey = claudeApiKey;
    this.#mainBranch = mainBranch;
  }

  repair(request: RepairRequest): AgentReport {
    installSandbox();
    if (needsStryker()) installStryker();
    execFileSync("npm", ["install", "--global", CLAUDE_CODE], {
      stdio: "inherit",
    });
    const sessionId = randomUUID();
    const report = this.#runClaude(request, sessionId);
    return { ...report, transcript: findTranscript(sessionId) };
  }

  #runClaude(request: RepairRequest, sessionId: string): AgentReport {
    try {
      return readAgentReport(
        execFileSync(
          "claude",
          [
            "--print",
            "--session-id",
            sessionId,
            "--model",
            MODEL,
            "--effort",
            "high",
            "--max-budget-usd",
            String(SPENDING_LIMIT_IN_DOLLARS),
            "--allowedTools",
            ALLOWED_TOOLS.join(","),
            "--plugin-dir",
            ORG_PLUGIN,
            "--output-format",
            "json",
            "--json-schema",
            JSON.stringify(REPORT_SCHEMA),
          ],
          {
            encoding: "utf8",
            env: buildAgentEnvironment(this.#claudeApiKey),
            input: writeRepairPrompt(request, this.#mainBranch),
            stdio: ["pipe", "pipe", "inherit"],
            timeout: TIME_LIMIT_IN_MINUTES * MILLISECONDS_PER_MINUTE,
          },
        ),
      );
    } catch (error) {
      return readFailedRun(error);
    }
  }
}
