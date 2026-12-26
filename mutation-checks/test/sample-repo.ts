import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const MUTATION_CHECKS = join(import.meta.dirname, "..");
const MAIN_BRANCH = "main";

interface CheckResult {
  passes: boolean;
  output: string;
}

/** A small TypeScript repo in git, tested with vitest. */
export class SampleRepo {
  readonly #directory = mkdtempSync(join(tmpdir(), "sample-repo-"));

  constructor(files: Record<string, string>) {
    symlinkSync(
      join(MUTATION_CHECKS, "node_modules"),
      join(this.#directory, "node_modules"),
    );
    this.write({
      "package.json": '{ "type": "module" }',
      ".gitignore": "node_modules",
      ...files,
    });
    this.#git("init", "--quiet", `--initial-branch=${MAIN_BRANCH}`);
    this.#git("add", ".");
    this.#git("commit", "--quiet", "--message", "Start");
    this.#git("switch", "--quiet", "--create", "change");
  }

  write(files: Record<string, string>): void {
    for (const [file, content] of Object.entries(files)) {
      const path = join(this.#directory, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
  }

  checkChangedMutants(): CheckResult {
    this.#git("add", ".");
    const { status, stdout, stderr } = spawnSync(
      "node",
      [join(MUTATION_CHECKS, "src/check-changed-mutants-cli.ts"), MAIN_BRANCH],
      { cwd: this.#directory, encoding: "utf8" },
    );
    return { passes: status === 0, output: stdout + stderr };
  }

  #git(...gitArguments: string[]): void {
    execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        ...gitArguments,
      ],
      { cwd: this.#directory },
    );
  }
}
