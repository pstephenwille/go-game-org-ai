#!/usr/bin/env bash
set -euo pipefail

readonly USAGE="Usage: publish-badge.sh <badge-file> <branch>"
readonly BADGE_FILE="${1:?$USAGE}"
readonly BRANCH="${2:?$USAGE}"

badge_name="$(basename "$BADGE_FILE")"
checkout="$(mktemp -d)"
cp "$BADGE_FILE" "$checkout/$badge_name"
cd "$checkout"
git init --quiet --initial-branch="$BRANCH"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git config credential.helper '!gh auth git-credential'
git add "$badge_name"
git commit --quiet --message "$(jq -r '"Badge for \(.label): \(.message)"' "$badge_name")"
git push --quiet --force "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY.git" "$BRANCH"
