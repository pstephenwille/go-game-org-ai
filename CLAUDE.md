# go-game-org-ai

The org's Claude Code plugin marketplace. `plugins/core` is enabled in every repo, so a change here affects every agent session.

## Setup

Once per clone: `claude plugin install core@go-game-org-ai --scope project`

## Commands

- Validate: `claude plugin validate . && claude plugin validate plugins/core`
- Check the rules file size: `scripts/check-rules-size.sh`
- Test the domain checks: in `domain-checks`, `npm run check && npm run typecheck && npm test` (needs `oasdiff`; `scripts/install-oasdiff.sh <dir>` and set `OASDIFF_BIN`)
- Test the package upgrades: in `package-upgrades`, `npm run check && npm run typecheck && npm test`
- Test the mutation checks: in `mutation-checks`, `npm run check && npm run typecheck && npm test`
- Test the domain MCP server: in `domain-mcp-server`, `npm run check && npm run typecheck && npm run build && npm test`
- Test the agent costs: in `agent-costs`, `npm run check && npm run typecheck && npm run build && npm test`
- Try a plugin change without publishing: from another repo, `claude --plugin-dir ~/projects/go-game-org-ai/plugins/core`

## Boundaries

- Add only what the org owns. A skill about one repo belongs in that repo; a skill about using a library belongs in that library's package. See `docs/adr/0001-agent-context-delivery.md`.
- `plugins/core/rules/org-rules.md` costs context in every session and is capped at 10,000 characters. Put task-specific guidance in a skill.
- Bump `version` in `plugins/core/.claude-plugin/plugin.json` with every change to `core`; repos don't receive it otherwise.
- `plugins/core/servers/domain.js` is built from `domain-mcp-server/`. Never edit it; run `npm run build` and commit the result.
- `plugins/core/hooks/post-agent-cost.mjs` is built from `agent-costs/`. Never edit it; run `npm run build` and commit the result. It comments on public pull requests, so it may post only costs and token counts (ADR 0006). When Anthropic adds a model or changes a price, update `agent-costs/src/list-prices.ts`. It recognizes the mutation check by its wording, so change `mutation-checks/src/describe-result.ts` and `agent-costs/src/mutation-fixes.ts` together. `package-upgrades/` uses the same code for the repair agent's comment, from `main`, so run its tests too.
- Domain repos pin `actions/` by version tag, so tag a release after changing `actions/` or `domain-checks/`. The layout they enforce is in `docs/domain-package-layout.md`; keep it, `domain-checks/` and `domain-mcp-server/` in step.
- `actions/upgrade-shared-packages`, `actions/start-package-upgrades` and `package-upgrades/` run in every repo from `main`, so a merge here takes effect everywhere at once (ADR 0002). `package-upgrades/` also starts the agent that repairs a failed upgrade and merges its own fix; keep its limits and its lack of GitHub access (ADR 0003).
- `actions/check-changed-mutants`, `actions/check-unfinished-work` and `mutation-checks/` decide whether a repo's tests are good enough to merge (ADR 0004). Repos pin the action by version tag. The repair agent may not change a repo's `mutation-testing.json`.
- `actions/measure-mutation-score`, `actions/measure-browser-mutation-score` (the website) and `actions/publish-mutation-score` keep each repo's mutation score current (ADR 0005). Repos pin them by version tag.
- `actions/publish-agent-costs` sums up the posted costs for a badge (ADR 0006). It reads the comments by the wording in `agent-costs/src/describe-cost.ts`. `go-game-domain` pins it by version tag.
- `mutation-checks` runs without its packages in a Rust repo, so only the TypeScript modules may import them. `src/stryker-plugins.ts` reaches into Stryker's vitest runner, so keep the versions exact and run the tests after an upgrade.
- Engineering terms are defined in `GLOSSARY.md`.
