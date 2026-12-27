import type { SourceSpan } from "./source-span.ts";

export interface SyntaxNode {
  type: string;
  loc: SourceSpan;
}

export function isSyntaxNode(value: unknown): value is SyntaxNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    "loc" in value
  );
}

export function listNodesWithin(value: unknown): SyntaxNode[] {
  if (Array.isArray(value)) return value.flatMap(listNodesWithin);
  if (!isSyntaxNode(value)) return [];
  return [value, ...Object.values(value).flatMap(listNodesWithin)];
}
