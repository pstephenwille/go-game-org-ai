import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface PublishedPackage {
  version: string;
  directory: string;
}

function run(command: string, commandArguments: string[], directory: string) {
  return spawnSync(command, commandArguments, {
    cwd: directory,
    encoding: "utf8",
  });
}

/** Returns undefined only when the registry says the package does not exist. */
export function fetchLatestPublished(
  packageName: string,
  directoryWithNpmrc: string,
): PublishedPackage | undefined {
  const view = run("npm", ["view", packageName, "version"], directoryWithNpmrc);
  if (view.status !== 0) {
    if (view.stderr.includes("E404")) return undefined;
    throw new Error(`Cannot look up ${packageName}: ${view.stderr}`);
  }
  const version = view.stdout.trim();
  const downloadDirectory = mkdtempSync(join(tmpdir(), "published-"));
  const pack = run(
    "npm",
    [
      "pack",
      `${packageName}@${version}`,
      "--silent",
      "--pack-destination",
      downloadDirectory,
    ],
    directoryWithNpmrc,
  );
  if (pack.status !== 0) {
    throw new Error(
      `Cannot download ${packageName}@${version}: ${pack.stderr}`,
    );
  }
  const archive = pack.stdout.trim();
  const extract = run("tar", ["xzf", archive], downloadDirectory);
  if (extract.status !== 0) {
    throw new Error(`Cannot extract ${archive}: ${extract.stderr}`);
  }
  return { version, directory: join(downloadDirectory, "package") };
}
