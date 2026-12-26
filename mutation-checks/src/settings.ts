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

export interface Settings {
  exceptions: Exception[];
  /** Files whose tests the mutation tool can't run itself. */
  testedByCommand?: TestedByCommand;
}

export const SETTINGS_FILE = "mutation-testing.json";

const EXCEPTION_FIELDS = ["file", "line", "mutation", "reason"] as const;

function requireCompleteException(
  exception: Partial<Exception>,
  index: number,
): void {
  for (const field of EXCEPTION_FIELDS) {
    if (!exception[field]?.trim()) {
      throw new Error(
        `${SETTINGS_FILE}: exception ${index + 1} needs a ${field}.`,
      );
    }
  }
}

export function readSettings(json: string): Settings {
  const { exceptions = [], testedByCommand }: Partial<Settings> =
    JSON.parse(json);
  exceptions.forEach(requireCompleteException);
  return { exceptions, testedByCommand };
}
