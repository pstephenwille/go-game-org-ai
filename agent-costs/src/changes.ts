import { tmpdir } from "node:os";

export interface ToolCall {
  id?: string;
  name: string;
  input: Record<string, unknown>;
}

const FILE_TOOLS = ["Edit", "Write", "NotebookEdit"];
const EDITOR_TOOLS =
  /^mcp__idea__(apply_patch|create_new_file|rename_refactoring)$/;
const COMMAND_START = String.raw`(?:^|[\n;&|(]|\bthen|\bdo|\belse)\s*(?:\w+=\S*\s+)*`;
const CHANGES_REPO = new RegExp(
  String.raw`${COMMAND_START}(?:git(?:\s+-[cC]\s+\S+)*\s+(?:commit|push|mv|rm|apply|cherry-pick|revert)\b|gh\s+pr\s+(?:create|merge)\b|(?:sed|perl)\s+(?:-\w+\s+)*-\w*i)`,
);
const MERGES = new RegExp(String.raw`${COMMAND_START}gh\s+pr\s+merge\b`);
const WRITES_IN_SCRIPT =
  /\bopen\([^)]*,\s*["'][wa]["']|\.write_text\(|\bwriteFileSync\(/;
const HEREDOC_BODY = /(<<-?\s*["']?(\w+)["']?[^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g;
const QUOTED = /"(?:\\.|[^"\\])*"|'[^']*'/g;
const WRITTEN_FILES =
  /(?:(?<![0-9&=-])>>?|\btee\s+(?:-a\s+)?)\s*([^\s;&|)>]+)/g;
const OUTSIDE_REPOS = /^(?:\/dev\/|\/tmp\/|\$|~\/\.claude\/|&)|\/\.claude\//;

function belongsToRepo(file: string): boolean {
  return !OUTSIDE_REPOS.test(file) && !file.startsWith(tmpdir());
}

function commandChangesCode(command: string): boolean {
  if (WRITES_IN_SCRIPT.test(command)) return true;
  const withoutScripts = command.replace(HEREDOC_BODY, "$1");
  const withoutText = withoutScripts.replace(QUOTED, "''");
  return (
    CHANGES_REPO.test(withoutText) ||
    [...withoutText.matchAll(WRITTEN_FILES)].some(([, file]) =>
      belongsToRepo(file),
    )
  );
}

function readCommand({ name, input }: ToolCall): string | undefined {
  return name === "Bash" && typeof input.command === "string"
    ? input.command
    : undefined;
}

export function changesCode(toolCall: ToolCall): boolean {
  const { name, input } = toolCall;
  if (EDITOR_TOOLS.test(name)) return true;
  if (FILE_TOOLS.includes(name)) {
    return belongsToRepo(String(input.file_path ?? input.notebook_path ?? ""));
  }
  const command = readCommand(toolCall);
  return command !== undefined && commandChangesCode(command);
}

export function listMergeCommands(toolCall: ToolCall): string[] {
  const command = readCommand(toolCall);
  return command !== undefined && MERGES.test(command) ? [command] : [];
}
