import { GitHubRepo } from "./github-repo.ts";
import { upgradeSharedPackages } from "./upgrade-shared-packages.ts";

function requireSetting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const outcome = upgradeSharedPackages(
  new GitHubRepo({
    owner: requireSetting("REPO_OWNER"),
    mainBranch: requireSetting("MAIN_BRANCH"),
    releaseWorkflow: requireSetting("RELEASE_WORKFLOW"),
  }),
);
console.log(`Shared packages: ${outcome}`);
if (outcome === "failed") process.exitCode = 1;
