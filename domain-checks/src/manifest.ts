import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { Problem } from "./problem.ts";

export const MANIFEST_FILE = "domain.json";
export const SUPPORTED_LAYOUT_VERSIONS = [1];

export interface DomainContext {
  name: string;
  subdomain: "core" | "supporting" | "generic";
}

export interface Manifest {
  name: string;
  layoutVersion: number;
  contexts: DomainContext[];
}

const manifestSchema = {
  type: "object",
  required: ["name", "layoutVersion", "contexts"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1 },
    layoutVersion: { type: "integer" },
    contexts: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["name", "subdomain"],
        additionalProperties: false,
        properties: {
          name: { type: "string", pattern: "^[a-z][a-z0-9-]*$" },
          subdomain: { enum: ["core", "supporting", "generic"] },
        },
      },
    },
  },
};

const ajv = new Ajv2020({ allErrors: true });
const isManifest = ajv.compile<Manifest>(manifestSchema);

export function readManifest(domainDirectory: string): Manifest | Problem[] {
  let content: unknown;
  try {
    content = JSON.parse(
      readFileSync(join(domainDirectory, MANIFEST_FILE), "utf8"),
    );
  } catch (error) {
    return [
      { file: MANIFEST_FILE, reason: `cannot be read as JSON (${error})` },
    ];
  }
  if (!isManifest(content)) {
    return [{ file: MANIFEST_FILE, reason: ajv.errorsText(isManifest.errors) }];
  }
  if (!SUPPORTED_LAYOUT_VERSIONS.includes(content.layoutVersion)) {
    return [
      {
        file: MANIFEST_FILE,
        reason: `layout version ${content.layoutVersion} is not supported; supported versions: ${SUPPORTED_LAYOUT_VERSIONS.join(", ")}`,
      },
    ];
  }
  return content;
}
