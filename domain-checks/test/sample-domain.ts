import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SAMPLE_DOMAIN = join(import.meta.dirname, "fixtures/sample-domain");

export function copySampleDomain(): string {
  const directory = mkdtempSync(join(tmpdir(), "sample-domain-"));
  cpSync(SAMPLE_DOMAIN, directory, { recursive: true });
  return directory;
}

export function replaceInFile(
  directory: string,
  file: string,
  search: string,
  replacement: string,
): void {
  const path = join(directory, file);
  const content = readFileSync(path, "utf8");
  if (!content.includes(search)) {
    throw new Error(`${file} does not contain ${search}`);
  }
  writeFileSync(path, content.replace(search, replacement));
}
