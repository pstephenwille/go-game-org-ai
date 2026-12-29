# Agents post what a pull request cost

After an agent merges a pull request in the engine, Players, Gameplay, the website or the Help Bot, the `core` plugin comments on it with about how much the agent cost to build it. The plugin does this because only the computer that ran the agent has its transcripts.

## What counts

- A **response** is everything an agent does after one message, until it stops. A response counts when it changes files, commits, pushes, or opens or merges a pull request. One that only talks is planning, and doesn't count.
- Each response counts toward the next pull request that the session merges, and only once. The rest of the response that merges it counts too.
- When one response merges several pull requests, the work between two merges counts toward the second. If there was none, the second says that its cost is with the first.
- Work by subagents counts toward the response that started them, whatever model they use. Summarizing a long conversation counts too.
- A merge in `go-game-domain` or `go-game-org-ai` also ends a piece of work, but gets no comment. Otherwise the next code repo would seem to have cost that work as well.
- A pull request that GitHub's own bot merges, such as an automatic upgrade, isn't an agent's merge.

## Mutation fixes

The comment also says how much of the cost went to **mutation fixes**: the work from a mutation check that finds survivors until the check passes (ADR 0004). It is part of the total, and $0 when no check found any.

- It starts when the agent sees the list of survivors, in the check's own output or in GitHub's log. A failed `changed-mutants` job alone doesn't start it, because the job can fail for other reasons. The survivors' own lines are enough if the output also names that job, since an agent may filter the log. Without the name they aren't, because the log of a mutation score lists older survivors the same way.
- It ends when the agent sees that the check passed, locally or on GitHub, or else at the merge.
- The Rust and TypeScript checks print the same text, so both are read the same way. **Changing the wording in `mutation-checks/src/describe-result.ts` means changing `agent-costs/src/mutation-fixes.ts` too.**

## The repair agent

The repair agent (ADR 0003) runs in GitHub's workflow, where our own code merges its pull request. That code posts the comment after the merge, in the same form.

- The total is the one Claude Code reports for the run, so it isn't an estimate, and the comment says so.
- Claude Code doesn't report mutation fixes separately. Their part is worked out from the run's transcript, as their share of the tokens' price.
- The upgrade is already merged and released by then, so a comment that can't be posted only leaves an error in the workflow's log.
- A repair that isn't merged reports its cost on its issue instead.

## How it works

- A Stop hook runs after each response, in a process of its own, so no response waits for it. It does nothing in a session without a `gh pr merge` command.
- It asks GitHub which pull requests were merged, and matches them to the session's merge commands by time and by number, branch or address. A command alone doesn't show whether the merge succeeded. A command that names its pull request by a variable matches only what was merged before the command ended, because another session may merge something at the same time.
- It keeps which replies it has counted, by their ids, in the plugin's data folder on that computer. Pull requests merged before the first run get no comment.
- The cost comes from the tokens in Claude Code's transcripts, at the API's list prices in `agent-costs/src/list-prices.ts`. A model that isn't on the list is named as left out, not guessed.
- The comment holds only costs, model names and token counts, because the pull requests are public and the conversation isn't.
- Errors go to `post-agent-cost.log` in the plugin's data folder.

## The summary

`actions/publish-agent-costs` works out the median and the middle half of the posted costs, so that one unusually large pull request doesn't stretch them. A daily workflow in `go-game-domain` runs it, because the page that shows the badge is there. It puts the badge on that repo's `agent-costs` branch.

- It covers pull requests merged in the last 30 days in the five code repos.
- The comments are the only record. A file of costs in a repo would be a second copy to keep in step.
- It reads only comments by the owner's account and GitHub's bot, because anyone can comment on a public pull request.
- A pull request whose cost is counted with another one is left out.

## Considered Options

- **Count when `gh pr merge` runs**: rejected. The response isn't finished, and a merge in the background or by a variable can't be read from the command.
- **Let the agent write the comment**: rejected. It can't see its own token counts, and would have to remember to do it.
- **Record how long the work took**: rejected. The time includes waiting for the owner, so it says little about the agent.

## Consequences

- The figures are estimates, except the repair agent's total. Whether a command changed files is judged from its text, so a response can land on the wrong side.
- Claude Code's transcript format isn't a public contract, so an update can break this. Before the release, a dry run over the transcripts of past sessions found 311 of 327 merged pull requests. Of the missing ones that were traced, one was merged by GitHub's bot, and no transcript shows a merge command for the rest.
- When a session works on two pull requests at once, all its work during a fix counts as fixing.
- A clone counts only once it has version 0.5.0 of the plugin or later.
- A merge that finishes more than an hour after its command started isn't noticed, unless the command ran in the background and the transcript says when it ended.
- When two sessions merge by a variable in the same minutes, one can still count the other's pull request, if it came up in both.
- Only `gh pr merge` in the command itself is noticed. A merge through `gh api`, or by a script file that the command runs, isn't, and its cost counts toward the session's next merge.
