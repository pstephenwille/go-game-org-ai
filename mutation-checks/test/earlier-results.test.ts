import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { forgetUnsettledResults } from "../src/earlier-results.ts";

function fileWithResults(statuses: string[]): string {
  const resultsFile = join(
    mkdtempSync(join(tmpdir(), "results-")),
    "results.json",
  );
  const mutants = statuses.map((status) => ({ status }));
  writeFileSync(
    resultsFile,
    JSON.stringify({ files: { "src/shop.ts": { source: "", mutants } } }),
  );
  return resultsFile;
}

function readStatuses(resultsFile: string): string[] {
  const { files } = JSON.parse(readFileSync(resultsFile, "utf8"));
  return files["src/shop.ts"].mutants.map(
    ({ status }: { status: string }) => status,
  );
}

describe("The results that a new score run starts from", () => {
  test("keep each mutant that was caught or missed", () => {
    const settled = ["Killed", "Survived", "NoCoverage"];
    const resultsFile = fileWithResults(settled);

    forgetUnsettledResults(resultsFile);

    assert.deepEqual(readStatuses(resultsFile), settled);
  });

  test("leave out a mutant that ran out of time or failed to run, so that it is tried again", () => {
    const resultsFile = fileWithResults(["Killed", "Timeout", "RuntimeError"]);

    forgetUnsettledResults(resultsFile);

    assert.deepEqual(readStatuses(resultsFile), ["Killed"]);
  });

  test("may be missing, as in the first run", () => {
    assert.doesNotThrow(() => forgetUnsettledResults("no-such-file.json"));
  });
});
