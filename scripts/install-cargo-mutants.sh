#!/usr/bin/env bash
set -euo pipefail

readonly VERSION=27.1.0
readonly SHA256=dfe6dc37d0342c891d2829b5a695aa57c2d0edecef7e7d0399a30cc6e206411e
readonly ARCHIVE=cargo-mutants-x86_64-unknown-linux-gnu.tar.gz
readonly TARGET_DIRECTORY="${1:?Usage: install-cargo-mutants.sh <target-directory>}"

mkdir -p "$TARGET_DIRECTORY"
cd "$TARGET_DIRECTORY"
curl --fail --silent --show-error --location --remote-name \
  "https://github.com/sourcefrog/cargo-mutants/releases/download/v${VERSION}/${ARCHIVE}"
echo "${SHA256}  ${ARCHIVE}" | sha256sum --check --quiet
tar -xzf "$ARCHIVE"
rm "$ARCHIVE"
