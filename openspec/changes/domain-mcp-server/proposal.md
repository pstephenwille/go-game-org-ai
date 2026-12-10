# Proposal

## Why

An agent working in a service repo has no reliable way to check what a domain term means or whether a name it is about to use is one the domain avoids. The domain package now carries that information, so this change lets agents ask for it.

## What Changes

- Add a read-only MCP server to the `core` plugin with two lookups: what a term means, and whether some text uses avoided words.
- The server reads the domain packages the current repo has installed, at their installed versions, or the repo itself when it is a domain package.
- Add one line to the org rules telling agents when to use the lookups.
- Correct ADR 0001: Claude Code starts a plugin's MCP server itself, so repos need no `.mcp.json`.
- Set up `go-game-engine` as the first consumer, which proves the slice and gives slice 4 its starting point.

## Capabilities

### New Capabilities

- `domain-lookup`: how agents look up a domain's terms and check wording against them.

### Modified Capabilities

None.

## Impact

- `go-game-org-ai`: new server code, its committed build, tests and CI; `core` goes to 0.2.0; ADR 0001 amended.
- `go-game-engine`: first commit, with the domain package, the `core` plugin and a thin CLAUDE.md.
- Every repo with `core` enabled starts the server in each session. Node must be installed.
