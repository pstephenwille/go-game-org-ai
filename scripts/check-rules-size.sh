#!/usr/bin/env bash
set -euo pipefail

readonly MAX_HOOK_OUTPUT_CHARACTERS=10000
RULES_FILE="$(dirname "$0")/../plugins/core/rules/org-rules.md"
readonly RULES_FILE

rules_size="$(LC_ALL=C.UTF-8 wc -m < "$RULES_FILE")"

if (( rules_size == 0 || rules_size > MAX_HOOK_OUTPUT_CHARACTERS )); then
  echo "org-rules.md has ${rules_size} characters; it must have between 1 and ${MAX_HOOK_OUTPUT_CHARACTERS}. Move longer guidance into a skill." >&2
  exit 1
fi

echo "org-rules.md: ${rules_size} of ${MAX_HOOK_OUTPUT_CHARACTERS} characters"
