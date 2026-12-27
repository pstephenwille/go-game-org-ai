export interface Position {
  line: number;
  column: number;
}

export interface SourceSpan {
  start: Position;
  end: Position;
}

/** Babel counts columns from 0, and Stryker's report counts them from 1. */
export function countFromOne({ start, end }: SourceSpan): SourceSpan {
  return {
    start: { line: start.line, column: start.column + 1 },
    end: { line: end.line, column: end.column + 1 },
  };
}

function isSamePosition(first: Position, second: Position): boolean {
  return first.line === second.line && first.column === second.column;
}

export function isSameSpan(first: SourceSpan, second: SourceSpan): boolean {
  return (
    isSamePosition(first.start, second.start) &&
    isSamePosition(first.end, second.end)
  );
}
