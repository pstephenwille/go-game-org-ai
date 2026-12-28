# Org Rules

These rules apply in every repo. Where a repo's CLAUDE.md or the user's instructions conflict with them, follow the repo or the user.

## Language

- **American English:** Write all code, comments, commit messages, PR descriptions and docs in American English.

## Core Principles

- **Single Responsibility:** Every module, class and function has one clear purpose. Avoid "and" names such as `fetchAndParse`.
- **Naming:** Use intention-revealing, searchable names. Extract magic numbers into named constants.
- **Full-word variables:** Every variable has a meaningful name, never a single character. When looping over employees, use `employee`. Import libraries under their full name: `zod`, not `z`.
- **Small and focused:** Keep functions short and flat, using early returns, at a single level of abstraction.
- **DRY and YAGNI:** Remove duplicated logic, but build no speculative abstractions.

## Domain Language

- **Look up before naming:** Before naming a domain concept in code, contracts or docs, look it up with the `domain` MCP server's `look_up_term`. Check new public names with `check_wording`, and judge its findings in context.

## Code Hygiene

- **Comments:** Write no inline comments. Express the comment as a well-named variable or function. Use doc blocks only to explain *why* a non-obvious decision was made.
- **Dead code:** Delete unused variables, imports, functions and commented-out blocks immediately.
- **Errors:** Fail fast with clear, actionable messages. Never swallow an exception silently.

## TypeScript

- **Types are documentation:** They clarify data shapes and intent for human readers.
- **Flat, concrete types:** Prefer explicit interfaces and standard unions over conditional, recursive or mapped types, `infer` and layered generics.
- **Lean on inference:** Leave internal variables unannotated when TypeScript already infers them.
- **Clarity wins:** If a type signature is harder to read than the JavaScript it describes, simplify it.

## Workflow and Testing

- **TDD:** Build one behavior at a time. Write a test and see it fail for the expected reason, write just enough code to pass it, then refactor with the tests green. Never write code first and add its tests afterward.
- **Tests:** Verify behavior and edge cases, not implementation details. Keep tests fast, deterministic and independent.
- **Expected results:** Take what a test expects from the spec or glossary, never from what the code does now. If neither says, ask the owner.
- **Unfinished work:** Merge a skipped test or an unfinished function only with an open issue. Put the issue's full URL in a block comment directly above it, as `Unfinished: <url>` for a function. Nothing a user can reach may lead to an unfinished feature.
- **Scope:** Make minimal, targeted changes. Refactor adjacent code only when it blocks a clean implementation.
- **Verification:** Run the repo's test suite and linter before calling a task complete.

## Git and Pull Requests

- **Sync before starting and before every push:** Run `git fetch origin`, then check the branch's PR with `gh pr view --json state`.
  - **PR merged or closed:** Never push to that branch. Start a new one from the latest `origin/<default-branch>` and move unmerged commits onto it.
  - **PR open, or no PR yet:** Rebase onto the latest `origin/<default-branch>` before pushing. Merge instead if someone else has pushed to the branch.
- **Verify, don't trust notes:** Check PR, branch and deploy state on GitHub before reporting it.
