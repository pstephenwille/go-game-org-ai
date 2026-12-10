import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const packageDirectory = join(import.meta.dirname, "..");
const redoclyManifest = require.resolve("@redocly/cli/package.json");
const redoclyBin = join(
  dirname(redoclyManifest),
  require(redoclyManifest).bin.redocly,
);

function runRedocly(redoclyArguments: string[]) {
  return spawnSync(
    process.execPath,
    [
      redoclyBin,
      ...redoclyArguments,
      "--config",
      join(packageDirectory, "redocly.yaml"),
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        REDOCLY_TELEMETRY: "off",
        REDOCLY_SUPPRESS_UPDATE_NOTICE: "true",
      },
    },
  );
}

/** Returns the lint errors, or undefined when the contract is valid. */
export function lintOpenApi(path: string): string | undefined {
  const result = runRedocly(["lint", path, "--format=stylish"]);
  return result.status === 0
    ? undefined
    : `${result.stdout}${result.stderr}`.trim();
}

export function bundleOpenApi(path: string, outputPath: string): void {
  const result = runRedocly(["bundle", path, "--output", outputPath]);
  if (result.status !== 0) {
    throw new Error(`Cannot bundle ${path}: ${result.stderr}`);
  }
}
