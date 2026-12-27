#!/usr/bin/env bash
set -euo pipefail

readonly SCORE_FILE="${1:?Usage: publish-mutation-score.sh <score-file>}"
readonly BRANCH=mutation-score

checkout="$(mktemp -d)"
cp "$SCORE_FILE" "$checkout/mutation-score.json"
cd "$checkout"
git init --quiet --initial-branch="$BRANCH"
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git config credential.helper '!gh auth git-credential'
git add mutation-score.json
git commit --quiet --message "Mutation score: $(jq -r .message mutation-score.json)"
git push --quiet --force "$GITHUB_SERVER_URL/$GITHUB_REPOSITORY.git" "$BRANCH"
