import { spawnSync } from "node:child_process";
import {
  existsSync,
  globSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseAsyncApi } from "./asyncapi.ts";
import { eventsAsOpenApi } from "./events-as-openapi.ts";
import { findDeprecatedTermsRemoved } from "./formal-model-changes.ts";
import { bundleOpenApi } from "./openapi.ts";
import type { Problem } from "./problem.ts";

const NO_CHANGES_FOUND = 0;
const CHANGES_FOUND = 1;
/** Raises checks that oasdiff rates as harmless but that break a consumer reading the field. */
const SEVERITY_LEVELS = join(import.meta.dirname, "../oasdiff-severity.txt");

async function writeComparable(
  contractPath: string,
  outputPath: string,
): Promise<void> {
  if (contractPath.endsWith("openapi.yaml")) {
    bundleOpenApi(contractPath, outputPath);
    return;
  }
  const document = await parseAsyncApi(contractPath);
  writeFileSync(outputPath, JSON.stringify(eventsAsOpenApi(document)));
}

function compare(
  publishedPath: string,
  candidatePath: string,
): string | undefined {
  const result = spawnSync(
    process.env.OASDIFF_BIN ?? "oasdiff",
    [
      "breaking",
      publishedPath,
      candidatePath,
      "--fail-on",
      "WARN",
      "--severity-levels",
      SEVERITY_LEVELS,
      "--format",
      "text",
    ],
    { encoding: "utf8" },
  );
  if (result.error) throw result.error;
  if (result.status === NO_CHANGES_FOUND) return undefined;
  if (result.status === CHANGES_FOUND) return result.stdout.trim();
  throw new Error(`oasdiff failed: ${result.stderr}`);
}

export async function findBreakingChanges(
  publishedDirectory: string,
  candidateDirectory: string,
): Promise<Problem[]> {
  const workDirectory = mkdtempSync(join(tmpdir(), "breaking-changes-"));
  const problems = findDeprecatedTermsRemoved(
    publishedDirectory,
    candidateDirectory,
  );
  try {
    for (const file of globSync("contracts/*/{openapi,asyncapi}.yaml", {
      cwd: publishedDirectory,
    }).sort()) {
      const candidateContract = join(candidateDirectory, file);
      if (!existsSync(candidateContract)) {
        problems.push({ file, reason: "contract removed" });
        continue;
      }
      const published = join(workDirectory, "published.json");
      const candidate = join(workDirectory, "candidate.json");
      await writeComparable(join(publishedDirectory, file), published);
      await writeComparable(candidateContract, candidate);
      const reason = compare(published, candidate);
      if (reason) problems.push({ file, reason });
    }
  } finally {
    rmSync(workDirectory, { recursive: true });
  }
  return problems;
}
