import { extname } from "node:path";
import { type ParserPlugin, parse } from "@babel/parser";
import { isMarkedUnfinished } from "./unfinished-work.ts";

export interface LineRange {
  firstLine: number;
  lastLine: number;
}

interface Comment {
  type: string;
  value: string;
  loc: { end: { line: number } };
}

interface SyntaxNode {
  type: string;
  loc: { start: { line: number }; end: { line: number } };
  leadingComments?: Comment[];
  /** What an export statement exports. */
  declaration?: SyntaxNode | null;
  /** The variables of a variable statement. */
  declarations?: { init?: SyntaxNode | null }[];
  /** What a property holds. */
  value?: unknown;
}

const FUNCTION_TYPES = [
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  "ClassMethod",
  "ClassPrivateMethod",
  "ObjectMethod",
];

function isSyntaxNode(value: unknown): value is SyntaxNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    "loc" in value
  );
}

function holdsFunction(node: SyntaxNode): boolean {
  if (FUNCTION_TYPES.includes(node.type)) return true;
  if (node.declaration) return holdsFunction(node.declaration);
  if (node.declarations) {
    return node.declarations.every(({ init }) => init && holdsFunction(init));
  }
  return isSyntaxNode(node.value) && holdsFunction(node.value);
}

function hasUnfinishedMark(node: SyntaxNode): boolean {
  const comment = node.leadingComments?.at(-1);
  return (
    comment?.type === "CommentBlock" &&
    comment.loc.end.line >= node.loc.start.line - 1 &&
    isMarkedUnfinished(`/*${comment.value}*/`)
  );
}

function listNodesWithin(value: unknown): SyntaxNode[] {
  if (Array.isArray(value)) return value.flatMap(listNodesWithin);
  if (!isSyntaxNode(value)) return [];
  return [value, ...Object.values(value).flatMap(listNodesWithin)];
}

export function findUnfinishedFunctions(
  file: string,
  source: string,
): LineRange[] {
  const plugins: ParserPlugin[] = ["typescript", "decorators"];
  if (extname(file) === ".tsx") plugins.push("jsx");
  const { program } = parse(source, { sourceType: "module", plugins });
  return listNodesWithin(program)
    .filter((node) => hasUnfinishedMark(node) && holdsFunction(node))
    .map(({ loc }) => ({ firstLine: loc.start.line, lastLine: loc.end.line }));
}
