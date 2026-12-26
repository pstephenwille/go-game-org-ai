import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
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
  readonly directory = mkdtempSync(join(tmpdir(), "sample-repo-"));

  constructor(files: Record<string, string>) {
    symlinkSync(
      join(MUTATION_CHECKS, "node_modules"),
      join(this.directory, "node_modules"),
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
      const path = join(this.directory, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content);
    }
  }

  read(file: string): string {
    return readFileSync(join(this.directory, file), "utf8");
  }

  listUnstagedChanges(): string[] {
    return this.#git("ls-files", "--modified", "--others", "--exclude-standard")
      .split("\n")
      .filter((file) => file !== "");
  }

  move(from: string, to: string): void {
    this.#git("mv", from, to);
  }

  stage(): void {
    this.#git("add", ".");
  }

  checkChangedMutants(): CheckResult {
    return this.#runCheck("check-changed-mutants-cli.ts", [MAIN_BRANCH]);
  }

  checkUnfinishedWorkWithoutTickets(): CheckResult {
    return this.#runCheck("check-unfinished-work-cli.ts", [], {
      GITHUB_EVENT_NAME: "push",
    });
  }

  #runCheck(
    script: string,
    scriptArguments: string[],
    environment: NodeJS.ProcessEnv = {},
  ): CheckResult {
    this.stage();
    const { status, stdout, stderr } = spawnSync(
      "node",
      [join(MUTATION_CHECKS, "src", script), ...scriptArguments],
      {
        cwd: this.directory,
        encoding: "utf8",
        env: { ...process.env, ...environment },
      },
    );
    return { passes: status === 0, output: stdout + stderr };
  }

  #git(...gitArguments: string[]): string {
    return execFileSync(
      "git",
      [
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        ...gitArguments,
      ],
      { cwd: this.directory, encoding: "utf8" },
    );
  }
}
