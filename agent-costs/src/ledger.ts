import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import type { ModelCall } from "./session.ts";
import type { Merge } from "./split.ts";

const LOCK_CHECK_IN_MILLISECONDS = 200;
/** A run takes seconds, so an older lock was left behind by one that was killed. */
const LONGEST_RUN_IN_MILLISECONDS = 120_000;

interface Entry {
  startedAt?: number;
  pullRequest?: string;
  callIds?: string[];
}

/** Remembers which work was counted toward which pull request, so that nothing counts twice. */
export class Ledger {
  readonly #file: string;
  readonly #entries: Entry[];

  constructor(directory: string, now: number) {
    this.#file = join(directory, "counted-work.jsonl");
    if (!existsSync(this.#file)) this.#append({ startedAt: now });
    this.#entries = readFileSync(this.#file, "utf8")
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => JSON.parse(line));
  }

  /** Pull requests that were merged before this computer started counting get no comment. */
  get startedAt(): number {
    return this.#entries[0]?.startedAt ?? 0;
  }

  get countedCallIds(): Set<string> {
    return new Set(this.#entries.flatMap(({ callIds = [] }) => callIds));
  }

  hasCounted({ url }: Merge): boolean {
    return this.#entries.some(({ pullRequest }) => pullRequest === url);
  }

  record({ url }: Merge, calls: ModelCall[]): void {
    this.#append({ pullRequest: url, callIds: calls.map(({ id }) => id) });
  }

  #append(entry: Entry): void {
    appendFileSync(this.#file, `${JSON.stringify(entry)}\n`);
  }
}

function tryToLock(lock: string): boolean {
  try {
    mkdirSync(lock);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    return false;
  }
}

function isLeftBehind(lock: string): boolean {
  const age =
    Date.now() -
    (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
  return age > LONGEST_RUN_IN_MILLISECONDS;
}

/** Two sessions, or two responses in a row, could otherwise post the same cost twice. */
export async function withLock(
  directory: string,
  run: () => void,
): Promise<void> {
  mkdirSync(directory, { recursive: true });
  const lock = join(directory, "lock");
  while (!tryToLock(lock)) {
    if (isLeftBehind(lock)) rmSync(lock, { recursive: true, force: true });
    else await wait(LOCK_CHECK_IN_MILLISECONDS);
  }
  try {
    run();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}
