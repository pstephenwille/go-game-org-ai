export interface LineRange {
  firstLine: number;
  lastLine: number;
}

export function containsAnyLine(
  { firstLine, lastLine }: LineRange,
  lines: number[],
): boolean {
  return lines.some((line) => firstLine <= line && line <= lastLine);
}
