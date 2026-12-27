import { existsSync, readFileSync } from "node:fs";

export interface Exception {
  file: string;
  /**
   * The source line, so that the exception lapses when someone edits it.
   * A TypeScript mutant may span several lines. Then it is all of them, separated by \n.
   * A Rust mutant is always named by its first line. Indentation doesn't matter.
   */
  line: string;
  mutation: string;
  /** Why the mutant makes no difference to what the code does. */
  reason: string;
}

export interface TestedByCommand {
  files: string[];
  command: string;
}

/**
 * Text that a free test can't judge, such as the instructions to a model.
 * Unlike an exception, it stays when someone rewords the text.
 */
export interface CoveredElsewhere {
  file: string;
  /** A constant outside any function that holds only text. */
  constant: string;
  /** Which control covers the text instead. */
  reason: string;
}

export interface Settings {
  exceptions: Exception[];
  coveredElsewhere: CoveredElsewhere[];
  /**
   * Vite serves a browser only what is in the repo's own folder, so Stryker
   * can't test a copy of the repo as it does elsewhere.
   */
  testsRunInBrowser: boolean;
  /** Files whose tests the mutation tool can't run itself. */
  testedByCommand?: TestedByCommand;
}

export const SETTINGS_FILE = "mutation-testing.json";

const EXCEPTION_FIELDS = ["file", "line", "mutation", "reason"] as const;
const COVERED_ELSEWHERE_FIELDS = ["file", "constant", "reason"] as const;

function requireFields<Field extends string>(
  entryName: string,
  entries: Partial<Record<Field, string>>[],
  fields: readonly Field[],
): void {
  entries.forEach((entry, index) => {
    for (const field of fields) {
      if (!entry[field]?.trim()) {
        throw new Error(
          `${SETTINGS_FILE}: ${entryName} ${index + 1} needs a ${field}.`,
        );
      }
    }
  });
}

export function readSettings(json: string): Settings {
  const {
    exceptions = [],
    coveredElsewhere = [],
    testsRunInBrowser = false,
    testedByCommand,
  }: Partial<Settings> = JSON.parse(json);
  requireFields("exception", exceptions, EXCEPTION_FIELDS);
  requireFields("coveredElsewhere", coveredElsewhere, COVERED_ELSEWHERE_FIELDS);
  return { exceptions, coveredElsewhere, testsRunInBrowser, testedByCommand };
}

export function loadSettings(): Settings {
  return readSettings(
    existsSync(SETTINGS_FILE) ? readFileSync(SETTINGS_FILE, "utf8") : "{}",
  );
}
