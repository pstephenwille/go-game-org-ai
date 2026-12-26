import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { Sample } from "./mutant-sample.ts";

/** Stryker tests in several processes, which share the sample through these files. */
export class SampleFiles {
  readonly #sampleFile: string;
  readonly #skippedFile: string;

  constructor(directory: string) {
    this.#sampleFile = join(directory, "sample.json");
    this.#skippedFile = join(directory, "skipped-mutants.txt");
  }

  writeSample(sample: Sample): void {
    writeFileSync(this.#sampleFile, JSON.stringify(sample));
  }

  readSample(): Sample {
    return JSON.parse(readFileSync(this.#sampleFile, "utf8"));
  }

  recordSkipped(mutantId: string): void {
    appendFileSync(this.#skippedFile, `${mutantId}\n`);
  }

  /** Stryker reports a mutant that no test covers without asking a test process, so the sample decides about it. */
  listTried(): string[] {
    const skipped = existsSync(this.#skippedFile)
      ? readFileSync(this.#skippedFile, "utf8").split("\n")
      : [];
    return this.readSample().mutantIds.filter(
      (mutantId) => !skipped.includes(mutantId),
    );
  }
}
