# Design

## Context

See proposal.md for motivation. `core` ships one hook today. Claude Code copies an installed plugin into a cache and does not install its npm dependencies. It starts a plugin's MCP servers with every session and passes the repo's path as `CLAUDE_PROJECT_DIR`. Domain packages follow `docs/domain-package-layout.md`, and `domain-checks` already reads the manifest.

## Goals / Non-Goals

**Goals:**

- Works in any repo with `core` enabled and Node 24, with no setup in that repo.
- Adds little to each session: two tools with short descriptions.

**Non-Goals:**

- ADR, contract or formal-model lookups. They come when something needs them.
- Blocking a commit on avoided words. Many are everyday English, so a hard check would mostly raise false alarms.
- Repos where the domain package is a dependency of a nested workspace package.

## Decisions

### A single committed build file

Source lives in `domain-mcp-server/`, and esbuild bundles it with the MCP SDK into `plugins/core/servers/domain.js`, which is committed. CI rebuilds it and fails on any difference.

Alternatives rejected: installing dependencies from a session hook, which is slow and needs the network; and writing the protocol by hand to avoid dependencies, which leaves us maintaining a protocol.

### Declared in the plugin, not in each repo

The plugin's `.mcp.json` starts the server with `node`. ADR 0001 expected each repo to commit its own `.mcp.json` and approve it; that consequence is removed.

### Finding domain packages

Read the repo's `package.json`, and for each direct dependency look for `node_modules/<name>/domain.json`. If the repo root has a `domain.json`, use the root instead. Files are read on each call, so an upgrade or a glossary edit takes effect without restarting.

### Tools

| Tool | Input | Answer |
|---|---|---|
| `look_up_term` | `term` | Definition, avoided words, context, domain and version |
| `check_wording` | `text` | Each avoided word, the term to use, context, and any glossary note |

Wording matches whole words, ignoring case and plural "s". Names are split at case changes, hyphens and underscores first, so `sendInvitation` is checked as two words. Defined terms are masked before matching, so a defined term never triggers a report about part of itself.

### When agents use them

One org rule: before naming a domain concept in code, contracts or docs, look it up; check the wording of new public names. The rule is always loaded, while a tool description alone might be overlooked.

### The proof repo is go-game-engine

It is empty and needs the domain package for slice 4 anyway. `go-game-fe` was considered, but Amplify builds would then need a registry token, which belongs in slice 7.

## Risks / Trade-offs

- [This machine can't download the domain package: npm sends `GITHUB_TOKEN`, which is now a token that can't read packages] → Before the final proof, the owner gives npm its own token in `~/.npmrc`. Everything else can be built without it.
- [A committed build can drift from its source] → CI compares them.
- [Everyday words such as "action" and "turn" get reported] → Results are worded as candidates. If agents find them noisy, revisit the _Avoid_ lists.
- [Every session starts a Node process] → Small, and only where `core` is enabled.
