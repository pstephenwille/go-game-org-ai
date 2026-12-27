# Surviving mutants block a merge

Agents write every change and merge it once CI passes, and the repair agent's fixes are merged with nobody reviewing them (ADR 0003), so a repo is only as safe as its tests. Mutation testing checks the tests: it makes small deliberate breaks in the code, called mutants, and a mutant that no test catches survives. A pull request now fails if a mutant survives on a line it changed. `actions/check-changed-mutants` runs the check, first in `go-game-engine`, then in `go-game-players`, `go-game-gameplay`, `go-game-help-bot` and `go-game-fe`. It uses `cargo-mutants` for Rust and Stryker for TypeScript and JavaScript in `src/` and `public/`. It refuses changed HTML, Vue and Svelte files in `src/`, because it can't check the code inside them. It ignores pages in `public/`.

A survivor needs a test, whose expected result comes from the spec or glossary and never from what the code happens to do. A mutant that makes no difference to what the code does is an exception, listed in the repo's `mutation-testing.json` with its reason. The exception names the line's text, so it lapses when someone edits that line. A TypeScript mutant may span several lines. Its exception names all of them in `line`, separated by `\n`, so that editing any of them ends it. A Rust exception names only the mutant's first line. Indentation doesn't matter. Skip markers in the code are refused, since they give no reason.

The repair agent can't change `mutation-testing.json`. When it finds a mutant that makes no difference, it stops and asks the owner.

## Stryker

- The action installs Stryker and configures it, so a repo only has to use the action. A repo's own Stryker configuration is not read, because it could hide mutants without a reason.
- Stryker breaks everything that contains a changed line, such as a condition over several lines of which one changed.
- A slow or stopped database fails tests just as a mutant does. So a mutant counts as caught only if the tests that failed pass again without it, and then the tests fail a second time with it, for whatever reason. The second time, only the test that failed runs. If it passes now, every test runs again, because another may still catch the mutant. This holds for every failure, because Stryker doesn't always say that a test ran out of time. A browser test that waited in vain for an element looks like any other.
- Tests get at least 30 seconds before they time out, because a slow database can hold them up. Browser tests keep the repo's own limit, because one whose element is gone waits for all of it.
- A new test process, with its own fresh DynamoDB Local, starts after every 25 mutants.
- Stryker tests a copy of the repo, except where tests run in a browser.
- The check fails when Stryker can't tell whether a mutant is caught, or didn't look at a changed file.
- A string that holds only whitespace is never tried or counted, wherever it is, because the owner doesn't want spacing to fail a build. **The check can miss a lost space that matters**, such as the one in `words.join(" ")`. Strings with any other text are still checked, and so are empty ones.
- Stryker has no type checking here, because its type checker needs a compiler API that TypeScript 7 no longer has. A mutant that only the compiler would refuse needs a test or an exception.

## Browser tests

The website's tests run in a browser and are the slowest. Trying every mutant of a change of about 370 lines hadn't finished after 16 minutes. So where `testsRunInBrowser` is set in `mutation-testing.json`, the check tries a sample:

- It chooses at most 40 mutants, spread evenly over the changed files and over the lines in each, and takes turns between the files. The choice uses no chance, so the same code always gives the same sample.
- It starts no more mutants after 5 minutes. If none has survived by then, it passes. How many it gets to depends on the machine, so a second run can try a few more or fewer of the same sample.
- It says how many mutants it tried, out of how many, and lists every survivor it found.

This gives up certainty: **the check can miss a gap in the tests**. The larger the change, the smaller the part it tries. The other repos still try every mutant.

Vite won't serve the engine's WebAssembly from outside the project, so Stryker can't test a copy of this repo. It breaks the changed files in place and puts them back, also when it is killed. The check therefore runs only on GitHub, and refuses to start on a developer's computer, where it could touch uncommitted work.

## Text covered elsewhere

Some text is judged by another control. The Help Bot's instructions to its model are one example: only the paid answer checks, which ask the real model, can tell whether they are right. A free test of such text would only repeat it. `coveredElsewhere` in `mutation-testing.json` names the file, the constant and the reason, which says what covers it. The entry stays when someone rewords the text, because an exception would lapse with every edit.

It excuses only the mutant that replaces the whole text, and only for a constant outside any function that holds nothing but text. The text's placeholders may hold only names, such as `${ADDRESS}`, so that no code goes unchecked with it. An entry that names any other constant has no effect, and all other code in the file is still checked.

The repair agent may not change a file listed there, because its repair is merged without anyone running the other control.

## Unfinished work

Unfinished work may merge if a ticket keeps track of it, so that it can't be forgotten:

- A skipped test has a block comment directly above it with the full URL of its ticket.
- An unfinished function has a block comment that says `Unfinished:` and gives the full URL. Mutants of that function may survive. In TypeScript the comment goes directly above the function, or above the variable, property or export that holds it.

A ticket is an issue on GitHub that is still open. A pull request fails once it is closed, until the skip or the mark is gone; releases and upgrades don't, since they have nothing to do with it. `actions/check-unfinished-work` checks this. The repair agent may leave nothing unfinished.

A ticket makes unfinished work tracked, not safe. Merging deploys to the live site or publishes a package, so no link, button or address may lead to an unfinished feature. No check can tell, so that is a rule for agents.

## Considered Options

- **Report survivors without blocking**: rejected. Agents merge once CI passes, so nobody would act on a report.
- **Check all the code on every pull request**: rejected. It is slow, and old gaps would block unrelated work.
- **Try every mutant of the website too**: rejected. It takes too long and uses too many resources.
- **Refuse every skipped test**: rejected. A feature can be merged before it is ready to be tested.
- **Block when a repo's score falls**: rejected. A score hides which line is untested, and one new gap can hide behind a new test elsewhere.

## Consequences

- Only changed source lines are checked, and a renamed file counts only for the lines that were edited. In TypeScript, a change that only deletes source lines isn't checked, because no changed line is left to break. `cargo-mutants` does check the lines next to a deletion. A pull request that only deletes or weakens tests passes, and shows up only in the repo's full score.
- Mutation testing finds missing tests, not missing rules, and it doesn't change constants. A passing check isn't proof that a change is right.
- Some survivors are backup guards, where a second check does the same job. They need a test or an exception too.
- `cargo-mutants` runs only a crate's Rust tests. Files covered by another command, such as the engine's WebAssembly bindings, are listed in `mutation-testing.json` with that command.
