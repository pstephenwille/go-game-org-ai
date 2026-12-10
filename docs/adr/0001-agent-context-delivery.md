# Agent context delivery: org plugin, owner-held skills, domain MCP server

Org-wide agent rules, shared skills and domain context reach every repo through one Claude Code plugin, `core`, published from this repo as a plugin marketplace. Everything else an agent needs lives with whoever owns it.

- **Rules**: `core` loads the org's always-on conventions (coding style, naming, testing) through a SessionStart hook that prints one rules file. A plugin cannot ship an always-on CLAUDE.md, so the hook is the only way to make plugin rules always-on.
- **Repo CLAUDE.md**: every repo keeps a thin CLAUDE.md of about 20 lines with only what an agent needs on every task and cannot get from the org: build, test and lint commands, the bounded context the repo implements and its boundary rule, and how to reach domain context. Coding style never goes there.
- **Skills live with their owner**: a skill for working in a repo lives in that repo's `.claude/skills`; a skill for using a library ships inside the library's package, versioned with its code; only org-owned practices, such as domain modeling, live in `core`. A consumer therefore carries skills only for what it depends on.
- **Domain context**: a read-only domain MCP server in `core` answers term, decision and formal-model questions. It reads only the domain packages installed in the current repo, at their pinned versions, so an agent never sees a glossary newer than the contracts its repo builds against, and never sees domains its repo does not depend on. Domain changes go through a pull request to the domain repo, where its CI checks them.
- **Domain-package layout**: the org owns a versioned layout that every domain package follows (manifest, glossary map, per-context glossaries and formal models, contracts, ADRs). The MCP server, the domain-modeling skills and domain-repo CI all read that layout, and a validator fails a domain repo whose package does not match the layout version it declares. Each domain owns its content; the org owns its shape.

This repo is the org's, separate from any personal agent configuration. Personal settings, permissions and model choices stay in each developer's own setup and never ship to other repos.

## Considered Options

- **Personal `~/.claude` symlinked from a config repo**: rejected; CI, cloud sessions and other developers never see it.
- **Converting the personal config repo into the org plugin**: rejected; it would ship one developer's preferences to every repo, and nothing would separate org rules from personal ones.
- **No CLAUDE.md in repos, skills only**: rejected; skills load only when their description matches the task, so commands and boundary rules that apply to every edit would be missed or rediscovered each session.
- **A product-level plugin per domain repo**: rejected; agents could read a newer glossary than the contracts their repo builds against, and each domain would add a marketplace to publish and an install for every clone.
- **Agents reading domain files from `node_modules`**: rejected; it works for lookups but cannot check wording against _Avoid_ lists or query formal models, and it leaves the MCP part of context delivery unproven.
- **An MCP server inside each domain package**: rejected; the same server code would be copied into every domain repo and drift.
- **One plugin per discipline (frontend, Rust, infrastructure)**: deferred; every skill found so far has an owning repo or package. A discipline plugin is added only when a skill turns up that no repo or package owns.

## Consequences

- The rules file is capped at 10,000 characters of hook output; anything longer becomes a skill.
- Each repo commits `.claude/settings.json` naming this marketplace and enabling `core`, and each clone still needs one `claude plugin install --scope project`.
- Marketplace auto-update is off by default, so a rule change reaches repos only after a version bump and an update.
- Each consumer repo commits a `.mcp.json` that starts the domain MCP server, and Claude Code asks for approval the first time it runs in a repo.
- Repos without Node, such as a Rust repo, still need Node available to run the server.
- A change to the domain-package layout is a breaking change for every domain repo; the server supports more than one layout version while domains migrate.
- Third-party skills that assume their own layout, such as a domain-modeling skill expecting `src/<context>/GLOSSARY.md`, are replaced by org skills that encode the org layout.
