import type { Upgrade } from "./repo.ts";

export function findPinnedVersions(
  packageFile: string,
  scope: string,
): Record<string, string> {
  const { dependencies, devDependencies } = JSON.parse(packageFile);
  const pinned: [string, string][] = Object.entries({
    ...dependencies,
    ...devDependencies,
  });
  return Object.fromEntries(pinned.filter(([name]) => name.startsWith(scope)));
}

/** Edits the text, so the file keeps its formatting and order. */
export function pinVersions(packageFile: string, upgrades: Upgrade[]): string {
  return upgrades.reduce(
    (text, { name, from, to }) =>
      text.replace(`"${name}": "${from}"`, `"${name}": "${to}"`),
    packageFile,
  );
}
