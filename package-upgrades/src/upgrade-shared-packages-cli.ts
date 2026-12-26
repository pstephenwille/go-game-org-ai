import { ClaudeRepairAgent } from "./claude-repair-agent.ts";
import { GitHubRepo } from "./github-repo.ts";
import { upgradeSharedPackages } from "./upgrade-shared-packages.ts";

function requireSetting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const mainBranch = requireSetting("MAIN_BRANCH");
const claudeApiKey = process.env.REPAIR_AGENT_API_KEY;
const outcome = upgradeSharedPackages(
  new GitHubRepo({
    owner: requireSetting("REPO_OWNER"),
    repository: requireSetting("GITHUB_REPOSITORY"),
    mainBranch,
    releaseWorkflow: requireSetting("RELEASE_WORKFLOW"),
  }),
  claudeApiKey ? new ClaudeRepairAgent(claudeApiKey, mainBranch) : undefined,
);
console.log(`Shared packages: ${outcome}`);
if (outcome === "failed") process.exitCode = 1;
