import { removeIndentation } from "./indentation.ts";
import type { Exception } from "./settings.ts";
import type { Survivor } from "./survivor.ts";

/** Matches the line's text and not its number, so an exception lasts until someone edits the code it is about. */
function explains(exception: Exception, survivor: Survivor): boolean {
  return (
    exception.file === survivor.file &&
    removeIndentation(exception.line) === survivor.line &&
    exception.mutation === survivor.mutation
  );
}

export function isException(
  survivor: Survivor,
  exceptions: Exception[],
): boolean {
  return exceptions.some((exception) => explains(exception, survivor));
}

export function findUnexplained(
  survivors: Survivor[],
  exceptions: Exception[],
): Survivor[] {
  return survivors.filter(
    (survivor) => !survivor.isUnfinished && !isException(survivor, exceptions),
  );
}
