import type { LineRange } from "./line-range.ts";
import { parseScript } from "./parse-script.ts";
import {
  isSyntaxNode,
  listNodesWithin,
  type SyntaxNode,
} from "./syntax-nodes.ts";
import { isMarkedUnfinished } from "./unfinished-work.ts";

interface Comment {
  type: string;
  value: string;
  loc: { end: { line: number } };
}

interface ExportStatement {
  declaration?: SyntaxNode | null;
}

interface VariableStatement {
  declarations?: { init?: SyntaxNode | null }[];
}

interface PropertyOrLiteral {
  value?: unknown;
}

interface CommentedNode
  extends SyntaxNode,
    ExportStatement,
    VariableStatement,
    PropertyOrLiteral {
  leadingComments?: Comment[];
}

const FUNCTION_TYPES = [
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  "ClassMethod",
  "ClassPrivateMethod",
  "ObjectMethod",
];

function holdsFunction(node: CommentedNode): boolean {
  if (FUNCTION_TYPES.includes(node.type)) return true;
  if (node.declaration) return holdsFunction(node.declaration);
  if (node.declarations) {
    return node.declarations.every(({ init }) => init && holdsFunction(init));
  }
  return isSyntaxNode(node.value) && holdsFunction(node.value);
}

function hasUnfinishedMark(node: CommentedNode): boolean {
  const comment = node.leadingComments?.at(-1);
  return (
    comment?.type === "CommentBlock" &&
    comment.loc.end.line >= node.loc.start.line - 1 &&
    isMarkedUnfinished(`/*${comment.value}*/`)
  );
}

export function findUnfinishedFunctions(
  file: string,
  source: string,
): LineRange[] {
  return listNodesWithin(parseScript(file, source))
    .filter((node) => hasUnfinishedMark(node) && holdsFunction(node))
    .map(({ loc }) => ({ firstLine: loc.start.line, lastLine: loc.end.line }));
}
