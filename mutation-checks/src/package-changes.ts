import { readFileSync } from "node:fs";
import type { StrykerReport } from "./stryker-report.ts";

export type PackageVersions = Record<string, string>;

export function readPackageVersions(): PackageVersions {
  const { dependencies = {}, devDependencies = {} } = JSON.parse(
    readFileSync("package.json", "utf8"),
  );
  return { ...dependencies, ...devDependencies };
}

export function findChangedPackages(
  earlier: PackageVersions,
  current: PackageVersions,
): string[] {
  return Object.keys(current).filter((name) => earlier[name] !== current[name]);
}

function mentionsPackage(source: string, name: string): boolean {
  return ['"', "'"].some(
    (quote) =>
      source.includes(`${quote}${name}${quote}`) ||
      source.includes(`${quote}${name}/`),
  );
}

/**
 * Stryker doesn't notice an upgrade. Only the files that import the package are
 * tried again, because a file that imports one of those has tests of its own.
 */
export function forgetResultsOfImporters(
  { files }: StrykerReport,
  packages: string[],
): void {
  for (const file of Object.values(files)) {
    if (packages.some((name) => mentionsPackage(file.source, name))) {
      file.mutants = [];
    }
  }
}
