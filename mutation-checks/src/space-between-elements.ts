interface PathToText {
  node: { type: string; value?: unknown };
  parentPath?: PathToText | null;
}

const ELEMENTS = ["JSXElement", "JSXFragment"];
const ONLY_SPACES = /^ +$/;
const QUOTED_SPACES = /^(["']) +\1$/;

/** React drops a space at the end of a line, so `{" "}` is how a page keeps one before a link. */
export function isSpaceBetweenElements({
  node,
  parentPath,
}: PathToText): boolean {
  return (
    node.type === "StringLiteral" &&
    ONLY_SPACES.test(String(node.value)) &&
    parentPath?.node.type === "JSXExpressionContainer" &&
    ELEMENTS.includes(parentPath.parentPath?.node.type ?? "")
  );
}

export function removesOnlySpaces(
  original: string,
  replacement?: string,
): boolean {
  return QUOTED_SPACES.test(original) && replacement === '""';
}
