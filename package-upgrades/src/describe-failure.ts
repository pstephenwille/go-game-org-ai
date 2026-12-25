import type { Upgrade } from "./repo.ts";

export function listUpgrades(upgrades: Upgrade[]): string {
  return upgrades
    .map(({ name, from, to }) => `- \`${name}\` from ${from} to ${to}`)
    .join("\n");
}

export function quoteError(error: unknown): string {
  return `\n\n\`\`\`\n${error instanceof Error ? error.message : error}\n\`\`\``;
}

export function describeFailure(upgrades: Upgrade[], reason: string): string {
  return `This repo could not move to the newest shared packages, so it keeps the versions it has.

${listUpgrades(upgrades)}

${reason}

The other repos keep the new versions. This issue closes itself when an upgrade succeeds.`;
}
