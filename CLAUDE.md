# go-game-org-ai

The org's Claude Code plugin marketplace. `plugins/core` is enabled in every repo, so a change here affects every agent session.

## Commands

- Validate: `claude plugin validate . && claude plugin validate plugins/core`
- Check the rules file size: `scripts/check-rules-size.sh`
- Try a change without publishing: from another repo, `claude --plugin-dir ~/projects/go-game-org-ai/plugins/core`

## Boundaries

- Add only what the org owns. A skill about one repo belongs in that repo; a skill about using a library belongs in that library's package. See `docs/adr/0001-agent-context-delivery.md`.
- `plugins/core/rules/org-rules.md` costs context in every session and is capped at 10,000 characters. Put task-specific guidance in a skill.
- Bump `version` in `plugins/core/.claude-plugin/plugin.json` with every change to `core`; repos don't receive it otherwise.
- Engineering terms are defined in `GLOSSARY.md`.
