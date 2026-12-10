import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as zod from "zod";
import { type Glossary, parseGlossary } from "./glossary.ts";

const MANIFEST_FILE = "domain.json";
const PACKAGE_FILE = "package.json";
const SUPPORTED_LAYOUT_VERSIONS = [1];

const manifestSchema = zod.object({
  name: zod.string(),
  layoutVersion: zod.number(),
  contexts: zod.array(zod.object({ name: zod.string() })),
});

const packageSchema = zod.object({
  version: zod.string().optional(),
  dependencies: zod.record(zod.string(), zod.string()).optional(),
  devDependencies: zod.record(zod.string(), zod.string()).optional(),
});

export interface Domain {
  name: string;
  version: string;
  glossaries: Glossary[];
}

export interface DomainLookup {
  domains: Domain[];
  problems: string[];
}

function readJson<Shape>(path: string, schema: zod.ZodType<Shape>): Shape {
  try {
    return schema.parse(JSON.parse(readFileSync(path, "utf8")));
  } catch (error) {
    throw new Error(`${path} cannot be read: ${error}`);
  }
}

function readDomain(directory: string, version: string): Domain {
  const manifest = readJson(join(directory, MANIFEST_FILE), manifestSchema);
  if (!SUPPORTED_LAYOUT_VERSIONS.includes(manifest.layoutVersion)) {
    throw new Error(
      `it uses layout version ${manifest.layoutVersion}, which is not supported; supported versions: ${SUPPORTED_LAYOUT_VERSIONS.join(", ")}`,
    );
  }
  const glossaries = manifest.contexts.map((context) => {
    const path = join(directory, "contexts", context.name, "GLOSSARY.md");
    const glossary = parseGlossary(readFileSync(path, "utf8"));
    return { ...glossary, title: glossary.title || context.name };
  });
  return { name: manifest.name, version, glossaries };
}

function collectDomain(
  lookup: DomainLookup,
  packageName: string,
  directory: string,
  version: string,
) {
  try {
    lookup.domains.push(readDomain(directory, version));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    lookup.problems.push(
      `The domain package ${packageName} could not be used: ${reason}`,
    );
  }
}

function findOwnDomain(repoDirectory: string): DomainLookup {
  const lookup: DomainLookup = { domains: [], problems: [] };
  const packagePath = join(repoDirectory, PACKAGE_FILE);
  const published = existsSync(packagePath)
    ? readJson(packagePath, packageSchema).version
    : undefined;
  const version = `${published ?? "unversioned"}, working files`;
  collectDomain(lookup, "in this repo", repoDirectory, version);
  return lookup;
}

export function findDomains(repoDirectory: string): DomainLookup {
  if (existsSync(join(repoDirectory, MANIFEST_FILE))) {
    return findOwnDomain(repoDirectory);
  }
  const noDomainPackage: DomainLookup = {
    domains: [],
    problems: [
      `No domain package found: ${repoDirectory} depends on none directly.`,
    ],
  };
  const repoPackagePath = join(repoDirectory, PACKAGE_FILE);
  if (!existsSync(repoPackagePath)) return noDomainPackage;

  const { dependencies, devDependencies } = readJson(
    repoPackagePath,
    packageSchema,
  );
  const packageNames = Object.keys({ ...dependencies, ...devDependencies });
  const lookup: DomainLookup = { domains: [], problems: [] };
  const missing: string[] = [];

  for (const packageName of packageNames) {
    const directory = join(repoDirectory, "node_modules", packageName);
    const packagePath = join(directory, PACKAGE_FILE);
    if (!existsSync(packagePath)) {
      missing.push(packageName);
    } else if (existsSync(join(directory, MANIFEST_FILE))) {
      const { version } = readJson(packagePath, packageSchema);
      collectDomain(lookup, packageName, directory, version ?? "unversioned");
    }
  }

  if (missing.length > 0) {
    lookup.problems.push(
      `Missing packages: ${missing.join(", ")}. Install the repo's dependencies; any of these may be a domain package.`,
    );
  }
  const foundNothing =
    lookup.domains.length === 0 && lookup.problems.length === 0;
  return foundNothing ? noDomainPackage : lookup;
}
