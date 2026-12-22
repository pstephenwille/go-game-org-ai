import { existsSync, globSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import ajvFormats from "ajv-formats";
import { parseAsyncApi } from "./asyncapi.ts";
import { type DomainContext, readManifest } from "./manifest.ts";
import { lintOpenApi } from "./openapi.ts";
import type { Problem } from "./problem.ts";

const GLOSSARY_MAP_FILE = "GLOSSARY-MAP.md";
const SCHEMA_SUFFIX = ".schema.json";
const ADR_NAME = /^(\d{4})-[a-z0-9-]+\.md$/;
const TERM_HEADING = /^\*\*[^*]+\*\*:$/m;
const MAPPING_EXTENSION = /(\.d)?\.[jt]s$/;

function subdirectories(path: string): string[] {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

function checkGlossaryMap(
  domainDirectory: string,
  contexts: DomainContext[],
): Problem[] {
  const path = join(domainDirectory, GLOSSARY_MAP_FILE);
  if (!existsSync(path))
    return [{ file: GLOSSARY_MAP_FILE, reason: "missing" }];
  const map = readFileSync(path, "utf8");
  return contexts
    .map((context) => `contexts/${context.name}/GLOSSARY.md`)
    .filter((glossary) => !map.includes(glossary))
    .map((glossary) => ({
      file: GLOSSARY_MAP_FILE,
      reason: `does not link to ${glossary}`,
    }));
}

function checkGlossaries(
  domainDirectory: string,
  contexts: DomainContext[],
): Problem[] {
  return contexts.flatMap((context) => {
    const file = `contexts/${context.name}/GLOSSARY.md`;
    const path = join(domainDirectory, file);
    if (!existsSync(path)) return [{ file, reason: "missing" }];
    const definesTerms = TERM_HEADING.test(readFileSync(path, "utf8"));
    return definesTerms ? [] : [{ file, reason: "defines no terms" }];
  });
}

function checkUndeclaredContexts(
  domainDirectory: string,
  contexts: DomainContext[],
): Problem[] {
  const declared = new Set(contexts.map((context) => context.name));
  return ["contexts", "contracts"].flatMap((parent) =>
    subdirectories(join(domainDirectory, parent))
      .filter((name) => !declared.has(name))
      .map((name) => ({
        file: `${parent}/${name}`,
        reason: "is not a context declared in domain.json",
      })),
  );
}

function checkAdrs(domainDirectory: string): Problem[] {
  const files = globSync("docs/adr/*", { cwd: domainDirectory }).sort();
  const seenNumbers = new Set<string>();
  return files.flatMap((file) => {
    const number = ADR_NAME.exec(basename(file))?.[1];
    if (!number) return [{ file, reason: "is not named NNNN-title.md" }];
    if (seenNumbers.has(number)) {
      return [{ file, reason: `reuses ADR number ${number}` }];
    }
    seenNumbers.add(number);
    return [];
  });
}

function checkOpenApi(domainDirectory: string): Problem[] {
  return globSync("contracts/*/openapi.yaml", { cwd: domainDirectory }).flatMap(
    (file) => {
      const reason = lintOpenApi(join(domainDirectory, file));
      return reason ? [{ file, reason }] : [];
    },
  );
}

async function checkAsyncApi(domainDirectory: string): Promise<Problem[]> {
  const problems: Problem[] = [];
  for (const file of globSync("contracts/*/asyncapi.yaml", {
    cwd: domainDirectory,
  })) {
    try {
      await parseAsyncApi(join(domainDirectory, file));
    } catch (error) {
      problems.push({ file, reason: String(error) });
    }
  }
  return problems;
}

function checkFixtures(domainDirectory: string): Problem[] {
  const ajv = new Ajv2020({ allErrors: true });
  ajvFormats.default(ajv);
  const problems: Problem[] = [];
  const schemaUrls = new Map<string, string>();

  for (const file of globSync(`contracts/*/schemas/*${SCHEMA_SUFFIX}`, {
    cwd: domainDirectory,
  }).sort()) {
    const path = join(domainDirectory, file);
    const name = basename(file, SCHEMA_SUFFIX);
    if (schemaUrls.has(name)) {
      problems.push({ file, reason: `reuses the schema name ${name}` });
      continue;
    }
    const url = pathToFileURL(path).href;
    try {
      ajv.addSchema(JSON.parse(readFileSync(path, "utf8")), url);
      schemaUrls.set(name, url);
    } catch (error) {
      problems.push({ file, reason: String(error) });
    }
  }

  for (const [name, url] of schemaUrls) {
    try {
      ajv.getSchema(url);
    } catch (error) {
      problems.push({ file: `${name}${SCHEMA_SUFFIX}`, reason: String(error) });
      schemaUrls.delete(name);
    }
  }

  for (const file of globSync("fixtures/*/*.json", {
    cwd: domainDirectory,
  }).sort()) {
    const schemaName = basename(dirname(file));
    const url = schemaUrls.get(schemaName);
    const validate = url ? ajv.getSchema(url) : undefined;
    if (!validate) {
      problems.push({ file, reason: `no usable schema named ${schemaName}` });
      continue;
    }
    try {
      const fixture = JSON.parse(
        readFileSync(join(domainDirectory, file), "utf8"),
      );
      if (!validate(fixture)) {
        problems.push({ file, reason: ajv.errorsText(validate.errors) });
      }
    } catch (error) {
      problems.push({ file, reason: String(error) });
    }
  }
  return problems;
}

/** A mapping states one of its context's records in the formal model, so it is named after that record's schema. */
function checkMappings(domainDirectory: string): Problem[] {
  return globSync("contexts/*/mappings/*", { cwd: domainDirectory })
    .sort()
    .flatMap((file) => {
      const context = basename(dirname(dirname(file)));
      const name = basename(file).replace(MAPPING_EXTENSION, "");
      const schema = `contracts/${context}/schemas/${name}${SCHEMA_SUFFIX}`;
      if (existsSync(join(domainDirectory, schema))) return [];
      return [
        {
          file,
          reason: `is named after no schema named ${name} in contracts/${context}`,
        },
      ];
    });
}

export async function validateDomain(
  domainDirectory: string,
): Promise<Problem[]> {
  const manifest = readManifest(domainDirectory);
  if (Array.isArray(manifest)) return manifest;
  const { contexts } = manifest;
  return [
    ...checkGlossaryMap(domainDirectory, contexts),
    ...checkGlossaries(domainDirectory, contexts),
    ...checkUndeclaredContexts(domainDirectory, contexts),
    ...checkAdrs(domainDirectory),
    ...checkOpenApi(domainDirectory),
    ...(await checkAsyncApi(domainDirectory)),
    ...checkFixtures(domainDirectory),
    ...checkMappings(domainDirectory),
  ];
}
