import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, test } from "node:test";
import { SampleFiles } from "../src/sample-files.ts";

const timeIsUp = { mutantIds: ["1", "2"], endsAt: 0 };
const timeIsLeft = {
  mutantIds: ["1", "2"],
  endsAt: Number.MAX_SAFE_INTEGER,
};

function createSampleFiles(): SampleFiles {
  return new SampleFiles(mkdtempSync(join(tmpdir(), "sample-")));
}

describe("A mutant that a test process asks about", () => {
  test("is started when it is in the sample and there is time left", () => {
    const files = createSampleFiles();
    files.writeSample(timeIsLeft);

    assert.equal(files.startTrying("1"), true);
    assert.deepEqual(files.listTried(), ["1", "2"]);
  });

  test("is left out of what was tried once the time is up", () => {
    const files = createSampleFiles();
    files.writeSample(timeIsUp);

    assert.equal(files.startTrying("1"), false);
    assert.deepEqual(files.listTried(), ["2"]);
  });

  test("is tried again after the time is up, when its first try in another process was inconclusive", () => {
    const files = createSampleFiles();
    files.writeSample(timeIsLeft);
    files.startTrying("1");
    files.writeSample(timeIsUp);

    assert.equal(files.startTrying("1"), true);
    assert.deepEqual(files.listTried(), ["1", "2"]);
  });
});
