# go-game-org-ai

Gives the AI agents in every go-game repo the same rules and the same way to look up the domain's terms.

- **`core`**, a Claude Code plugin: the org's rules, and an MCP server that answers what a term means from the version of the semantic layer the repo builds with
- **Checks that every repo's CI shares**, such as whether a domain package has the right layout
- **A mutation score for each repo**, which says how many small deliberate breaks in its code the tests catch
- **Automatic upgrades** of the shared packages, with an agent that tries to repair a repo when an upgrade breaks it

It is one of seven repos behind [go.swille.site](https://go.swille.site), a website for playing Go that AI agents build. [How this is built](https://github.com/pstephenwille/go-game-domain/blob/main/HOW-THIS-IS-BUILT.md) shows the whole system.

See [CLAUDE.md](CLAUDE.md) for setup and commands.
