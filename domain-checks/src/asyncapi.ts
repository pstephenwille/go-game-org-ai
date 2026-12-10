import { readFileSync } from "node:fs";
import { type AsyncAPIDocumentInterface, Parser } from "@asyncapi/parser";

const ERROR_SEVERITY = 0;

export class InvalidAsyncApiError extends Error {}

export async function parseAsyncApi(
  path: string,
): Promise<AsyncAPIDocumentInterface> {
  const { document, diagnostics } = await new Parser().parse(
    readFileSync(path, "utf8"),
    { source: path },
  );
  const errors = diagnostics.filter(
    (diagnostic) => diagnostic.severity === ERROR_SEVERITY,
  );
  if (!document || errors.length > 0) {
    throw new InvalidAsyncApiError(
      errors
        .map((error) => `${error.path.join(".")}: ${error.message}`)
        .join("; "),
    );
  }
  return document;
}
