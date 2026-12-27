import { parseScript } from "./parse-script.ts";
import { countFromOne, type SourceSpan } from "./source-span.ts";

export interface TextConstant extends SourceSpan {
  name: string;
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
    return [{ name: id.name, ...countFromOne(init.loc) }];
  });
}

export function findTextConstants(
  file: string,
  source: string,
): TextConstant[] {
  return parseScript(file, source).body.flatMap(findTextConstantsIn);
}
