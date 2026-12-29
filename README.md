# go-game-org-ai

Gives the AI agents in every go-game repo the same rules and the same way to look up the domain's terms.

- **`core`**, a Claude Code plugin: the org's rules, and an MCP server that answers what a term means from the version of the semantic layer the repo builds with
- **Checks that every repo's CI shares**, such as whether a domain package has the right layout
- **A mutation score for each repo**, which says how many small deliberate breaks in its code the tests catch
- **Automatic upgrades** of the shared packages, with an agent that tries to repair a repo when an upgrade breaks it

It is one of seven repos behind [go.swille.site](https://go.swille.site), a website for playing Go that AI agents build. [How this is built](https://github.com/pstephenwille/go-game-domain/blob/main/HOW-THIS-IS-BUILT.md) shows the whole system.

## Try it

- **Look up a term, as an agent does.** With Git and Node 24, and nothing to install:

  ```sh
  git clone https://github.com/pstephenwille/go-game-org-ai.git
  git clone https://github.com/pstephenwille/go-game-domain.git
  cd go-game-domain
  echo '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"look_up_term","arguments":{"term":"Rematch"}}}' |
    node ../go-game-org-ai/plugins/core/servers/domain.js
  ```

  The MCP server answers in about 35 words, instead of the more than 7,000 in the whole semantic layer:

  > **Rematch** (Players context, go-game 0.24.0, working files)<br>
  > A Challenge a Player makes to their Opponent from a Game that has ended, on the same Board Size. Only that Opponent can accept it.<br>
  > Avoid: Return game, replay

- **See what starts an upgrade.** When `go-game-domain` publishes, [the last step of its workflow](https://github.com/pstephenwille/go-game-domain/blob/main/.github/workflows/publish.yml) runs [`start-package-upgrades`](actions/start-package-upgrades/action.yml), which starts [`upgrade-shared-packages`](actions/upgrade-shared-packages/action.yml) in the five repos that install it. Each one merges the new version only if its own checks pass.
- **Read a repair.** If the checks fail, the action opens an issue and an agent tries to fix the code. In a planned trial, a new version of the semantic layer broke the engine: here is [the issue](https://github.com/pstephenwille/go-game-engine/issues/22), and [the agent's fix](https://github.com/pstephenwille/go-game-engine/pull/23), merged once the checks passed. In a second trial, the agent [stopped and asked the owner](https://github.com/pstephenwille/go-game-engine/issues/25). [ADR 0003](docs/adr/0003-an-agent-repairs-failed-upgrades.md) sets the agent's limits.

## Work on it

See [CLAUDE.md](CLAUDE.md) for setup and commands.
