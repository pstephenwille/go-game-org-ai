# Tasks

## 1. Server

- [x] 1.1 Scaffold `domain-mcp-server` with Biome, TypeScript, tests and the esbuild bundle; verify check, typecheck and build pass
- [x] 1.2 Find and read domain packages; verify a test per scenario under "Use the installed domain version", "Read the domain repo itself" and "Explain a missing domain"
- [x] 1.3 Implement `look_up_term`; verify a test per scenario under "Look up a term"
- [x] 1.4 Implement `check_wording`; verify a test per scenario under "Check wording" and "Treat reports as advice"
- [x] 1.5 Serve both tools; verify a test that starts the built file, calls each tool and finds the repo unchanged

## 2. Plugin

- [x] 2.1 Add the server and the org rule to `core` at 0.2.0; verify plugin validation and the rules size check pass
- [x] 2.2 Add tests and the build comparison to CI; verify CI fails when the committed build is stale
- [x] 2.3 Amend ADR 0001 and update CLAUDE.md; verify neither mentions a per-repo `.mcp.json`
- [ ] 2.4 Merge and tag `v0.3.0`; verify a session in `go-game-domain` looks up a term

## 3. Prove it in a consumer

- [ ] 3.1 Set up `go-game-engine` with the domain package, `core`, a thin CLAUDE.md and CI that installs dependencies; verify CI passes
- [ ] 3.2 Start a session in `go-game-engine`; verify the agent answers what Komi is by calling the lookup, and names version 0.1.0

## Workflow follow-up

- Link this change from go-game-org-ai issue #2, and close the issue after 3.2.
- Archive the change.
