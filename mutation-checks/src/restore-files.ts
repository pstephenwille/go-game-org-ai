import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const STRYKER_SETUP_FILE = /^stryker-setup-\d+\.js$/;

/**
 * Stryker puts back the files it broke, but not when it is killed, as happens
 * when the system runs out of memory. Uncommitted work would then be lost.
 */
export function restoreAfter<Result>(
  files: string[],
  breakFiles: () => Result,
): Result {
  const originals = files.map((file) => ({ file, code: readFileSync(file) }));
  try {
    return breakFiles();
  } finally {
    for (const { file, code } of originals) {
      if (!readFileSync(file).equals(code)) writeFileSync(file, code);
    }
    readdirSync(".")
      .filter((file) => STRYKER_SETUP_FILE.test(file))
      .forEach((file) => {
        rmSync(file);
      });
  }
}
