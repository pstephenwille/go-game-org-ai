#!/usr/bin/env bash
set -euo pipefail

readonly VERSION=1.42.0
readonly SHA256=38e86350eac8a1cb6e0dfe2e87b0fee04ebb44f552e2db693ce7284cbaed9462
readonly ARCHIVE="oasdiff_${VERSION}_linux_amd64.tar.gz"
readonly TARGET_DIRECTORY="${1:?Usage: install-oasdiff.sh <target-directory>}"

mkdir -p "$TARGET_DIRECTORY"
cd "$TARGET_DIRECTORY"
curl --fail --silent --show-error --location --remote-name \
  "https://github.com/oasdiff/oasdiff/releases/download/v${VERSION}/${ARCHIVE}"
echo "${SHA256}  ${ARCHIVE}" | sha256sum --check --quiet
tar -xzf "$ARCHIVE" oasdiff
