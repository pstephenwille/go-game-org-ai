import type { AsyncAPIDocumentInterface } from "@asyncapi/parser";

const PARSER_EXTENSION = "x-parser-";

function withoutParserExtensions(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutParserExtensions);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !key.startsWith(PARSER_EXTENSION))
      .map(([key, child]) => [key, withoutParserExtensions(child)]),
  );
}

/**
 * AsyncAPI diff tools do not judge changes inside a payload, but OpenAPI ones
 * do. An event a service sends has the same compatibility rules as a response,
 * and one it receives has those of a request.
 */
export function eventsAsOpenApi(document: AsyncAPIDocumentInterface) {
  const paths: Record<string, unknown> = {};
  for (const operation of document.operations().all()) {
    for (const channel of operation.channels().all()) {
      for (const message of operation.messages().all()) {
        const content = {
          "application/json": {
            schema: withoutParserExtensions(message.payload()?.json() ?? {}),
          },
        };
        const address = encodeURIComponent(channel.address() ?? channel.id());
        const path = `/${operation.action()}/${address}/${message.id()}`;
        paths[path] = operation.isSend()
          ? { get: { responses: { 200: { description: "Event", content } } } }
          : {
              post: {
                requestBody: { required: true, content },
                responses: { 204: { description: "Received" } },
              },
            };
      }
    }
  }
  return {
    openapi: "3.1.0",
    info: { title: "Events", version: document.info().version() },
    paths,
  };
}
