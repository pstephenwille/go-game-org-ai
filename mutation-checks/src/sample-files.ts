import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { mayTry, type Sample } from "./mutant-sample.ts";

function readLines(file: string): string[] {
  return existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
}

/** Stryker tests in several processes, which share the sample through these files. */
export class SampleFiles {
  readonly #sampleFile: string;
  readonly #startedFile: string;
  readonly #skippedFile: string;

  constructor(directory: string) {
    this.#sampleFile = join(directory, "sample.json");
    this.#startedFile = join(directory, "started-mutants.txt");
    this.#skippedFile = join(directory, "skipped-mutants.txt");
  }

  writeSample(sample: Sample): void {
    writeFileSync(this.#sampleFile, JSON.stringify(sample));
  }

  /** Stryker repeats an inconclusive try in a new process. Skipping that would hide the problem. */
  startTrying(mutantId: string): boolean {
    const isRepeated = readLines(this.#startedFile).includes(mutantId);
    if (isRepeated) return true;
    const isStarted = mayTry(mutantId, this.#readSample(), Date.now());
    appendFileSync(
      isStarted ? this.#startedFile : this.#skippedFile,
      `${mutantId}\n`,
    );
    return isStarted;
  }

  /** Stryker reports a mutant that no test covers without asking a test process, so it counts as tried. */
  listTried(): string[] {
    const skipped = readLines(this.#skippedFile);
    return this.#readSample().mutantIds.filter(
      (mutantId) => !skipped.includes(mutantId),
    );
  }

  #readSample(): Sample {
    return JSON.parse(readFileSync(this.#sampleFile, "utf8"));
  }
}
