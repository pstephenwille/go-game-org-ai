# An agent repairs failed upgrades and merges its own fix

When a repo's checks fail with the newest shared packages (ADR 0002), Claude Code runs in that repo's upgrade workflow and tries to repair it. An issue is opened first. If the agent's fix passes the repo's checks, it is merged through a pull request and released, with nobody reviewing it, and the issue is closed. If not, the issue stays open, says what the agent tried, and is assigned to the owner.

The agent only edits files and runs checks. Our own tested code does everything that reaches GitHub: committing, opening the pull request, starting the checks and merging.

## Limits

- One run for each set of versions, of at most 20 minutes and about $5. A hidden note in the issue keeps a restarted upgrade from paying for a second try.
- It has no GitHub token, and the Claude API key is hidden from the commands it runs. They run in Claude Code's sandbox, which also blocks `sudo` and Docker, since either could be used to read the key.
- Its fix is thrown away if it changes a shared package's version, the scripts that run the checks, the workflows, or the repo's instructions to agents.
- If it changes or deletes an existing test, the pull request says which and why, and the owner is notified after the merge.
- It starts only when the checks fail. A package that can't be installed, or a main branch that moved on, goes straight to the owner.

## Considered Options

- **The owner reviews every repair**: rejected. The repo would stay behind until someone looked, which is what automatic upgrades exist to end. The checks already decide whether an upgrade reaches the live site.
- **`claude-code-action`**: rejected. It is built around an agent that comments and pushes with its own GitHub access, and our code could not check the fix before it reached GitHub.
- **A hosted agent outside CI**: rejected. It would need its own copy of each repo's tools and access to the private packages, which the workflow already has.
- **A run for every failure, with no memory of earlier tries**: rejected. Two packages published close together would pay twice for the same failure.

## Consequences

- A wrong fix that the checks don't catch reaches the live site. A repair is only as safe as the repo's tests.
- A linter, compiler or test setting could still be loosened. The agent is told not to, and the pull request shows it, but nothing blocks it.
- The spending limit is checked between the model's responses, so a run can pass it slightly. The key's own monthly limit is the hard stop.
- A repo whose tests start a container must start it as a service in its upgrade workflow instead, and let its tests use one that is already running. The agent can't run those tests otherwise.
- Each repo keeps the key as the secret `UPGRADE_REPAIR_API_KEY`. Without it, a failed upgrade opens an issue assigned to the owner, as before.
