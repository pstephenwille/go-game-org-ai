import { extname } from "node:path";
import { type ParserPlugin, parse } from "@babel/parser";
import type { LineRange } from "./line-range.ts";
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

interface SyntaxNode
  extends ExportStatement,
    VariableStatement,
    PropertyOrLiteral {
  type: string;
  loc: { start: { line: number }; end: { line: number } };
  leadingComments?: Comment[];
}

const TYPED_EXTENSIONS = [".ts", ".mts", ".cts"];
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

function findLanguagePlugins(file: string): ParserPlugin[] {
  const extension = extname(file);
  if (extension === ".tsx") return ["typescript", "jsx"];
  return TYPED_EXTENSIONS.includes(extension) ? ["typescript"] : ["jsx"];
}

export function findUnfinishedFunctions(
  file: string,
  source: string,
): LineRange[] {
  const { program } = parse(source, {
    sourceType: "module",
    plugins: [...findLanguagePlugins(file), "decorators"],
  });
  return listNodesWithin(program)
    .filter((node) => hasUnfinishedMark(node) && holdsFunction(node))
    .map(({ loc }) => ({ firstLine: loc.start.line, lastLine: loc.end.line }));
}
