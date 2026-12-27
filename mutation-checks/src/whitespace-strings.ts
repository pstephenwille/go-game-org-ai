import { parseScript } from "./parse-script.ts";
import { countFromOne, type SourceSpan } from "./source-span.ts";
import { listNodesWithin } from "./syntax-nodes.ts";

interface StringNode {
  type: string;
  value?: unknown;
  expressions?: unknown[];
  quasis?: { value: { cooked?: string | null } }[];
}

const ONLY_WHITESPACE = /^\s+$/;

function readText({ type, value, expressions, quasis }: StringNode): string {
  if (type === "StringLiteral") return String(value);
  const isPlainTemplate =
    type === "TemplateLiteral" && expressions?.length === 0;
  return (isPlainTemplate && quasis?.[0].value.cooked) || "";
}

/** The owner decided that spacing never fails a build, even where code needs it (ADR 0004). */
export function isWhitespaceString(node: StringNode): boolean {
  return ONLY_WHITESPACE.test(readText(node));
}

export function findWhitespaceStrings(
  file: string,
  source: string,
): SourceSpan[] {
  return listNodesWithin(parseScript(file, source))
    .filter(isWhitespaceString)
    .map(({ loc }) => countFromOne(loc));
}
