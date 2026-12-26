import { parseScript } from "./parse-script.ts";

/** Counted from 1, as in Stryker's report. */
export interface Position {
  line: number;
  column: number;
}

export interface TextConstant {
  name: string;
  start: Position;
  end: Position;
}

interface ConstantValue {
  type: string;
  expressions?: { type: string }[];
}

type Statement = ReturnType<typeof parseScript>["body"][number];

/** Code in a placeholder would go unchecked with the text around it, so only names may be there. */
function holdsOnlyText(value: ConstantValue): boolean {
  if (value.type === "StringLiteral") return true;
  return (
    value.type === "TemplateLiteral" &&
    (value.expressions ?? []).every(({ type }) => type === "Identifier")
  );
}

function findDeclaration(statement: Statement) {
  return statement.type === "ExportNamedDeclaration"
    ? statement.declaration
    : statement;
}

function findTextConstantsIn(statement: Statement): TextConstant[] {
  const declaration = findDeclaration(statement);
  if (
    declaration?.type !== "VariableDeclaration" ||
    declaration.kind !== "const"
  ) {
    return [];
  }
  return declaration.declarations.flatMap(({ id, init }) => {
    if (id.type !== "Identifier" || !init?.loc) return [];
    if (!holdsOnlyText(init)) return [];
    const { start, end } = init.loc;
    return [
      {
        name: id.name,
        start: { line: start.line, column: start.column + 1 },
        end: { line: end.line, column: end.column + 1 },
      },
    ];
  });
}

export function findTextConstants(
  file: string,
  source: string,
): TextConstant[] {
  return parseScript(file, source).body.flatMap(findTextConstantsIn);
}
