import type { Upgrade } from "./repo.ts";

export function describeFailure(upgrades: Upgrade[], reason: string): string {
  const upgradeList = upgrades
    .map(({ name, from, to }) => `- \`${name}\` from ${from} to ${to}`)
    .join("\n");
  return `This repo could not move to the newest shared packages, so it keeps the versions it has.

${upgradeList}

${reason}

The other repos keep the new versions. This issue closes itself when an upgrade succeeds.`;
}
