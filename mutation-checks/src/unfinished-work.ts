export interface Ticket {
  url: string;
  /** Where the code names it, as file:line. */
  places: string[];
}

const TICKET_URL = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+/;
const UNFINISHED_MARK = new RegExp(`\\bUnfinished: <?(${TICKET_URL.source})`);
const BLOCK_COMMENT = /\/\*[\s\S]*?\*\//g;
const SKIPPED_TEST =
  /#\[ignore\b|\b(?:test|it|describe|suite)(?:\.\w+)*\.(?:skip|todo)\b|\b(?:skip|todo): true\b/;
const RUST_ATTRIBUTE = /^\s*#\[/;

interface SkippedTest {
  place: string;
  ticketUrl?: string;
}

interface UnfinishedCode {
  place: string;
  ticketUrl: string;
}

function readBlockCommentAbove(lines: string[], lineIndex: number): string {
  const above = lines.slice(0, lineIndex);
  while (RUST_ATTRIBUTE.test(above.at(-1) ?? "")) above.pop();
  if (!above.at(-1)?.trimEnd().endsWith("*/")) return "";
  const start = above.findLastIndex((line) => line.includes("/*"));
  return above.slice(start).join("\n");
}

function findSkippedTests(sources: Record<string, string>): SkippedTest[] {
  return Object.entries(sources).flatMap(([file, source]) => {
    const lines = source.split("\n");
    return lines.flatMap((line, index) =>
      SKIPPED_TEST.test(line)
        ? [
            {
              place: `${file}:${index + 1}`,
              ticketUrl: readBlockCommentAbove(lines, index).match(
                TICKET_URL,
              )?.[0],
            },
          ]
        : [],
    );
  });
}

function findUnfinishedCode(sources: Record<string, string>): UnfinishedCode[] {
  return Object.entries(sources).flatMap(([file, source]) =>
    [...source.matchAll(BLOCK_COMMENT)].flatMap((comment) => {
      const ticketUrl = comment[0].match(UNFINISHED_MARK)?.[1];
      const lineNumber = source.slice(0, comment.index).split("\n").length;
      return ticketUrl ? [{ place: `${file}:${lineNumber}`, ticketUrl }] : [];
    }),
  );
}

export function isMarkedUnfinished(source: string): boolean {
  return findUnfinishedCode({ source }).length > 0;
}

export function findSkippedTestsWithoutTicket(
  sources: Record<string, string>,
): string[] {
  return findSkippedTests(sources)
    .filter(({ ticketUrl }) => !ticketUrl)
    .map(({ place }) => place);
}

export function findTickets(sources: Record<string, string>): Ticket[] {
  const placesByUrl = new Map<string, string[]>();
  const unfinishedWork = [
    ...findSkippedTests(sources),
    ...findUnfinishedCode(sources),
  ];
  for (const { place, ticketUrl } of unfinishedWork) {
    if (!ticketUrl) continue;
    placesByUrl.set(ticketUrl, [...(placesByUrl.get(ticketUrl) ?? []), place]);
  }
  return Array.from(placesByUrl, ([url, places]) => ({ url, places }));
}
