# Proposal

## Why

Two agents can change cairn at the same time. Each needs to prove its change works without touching another review or a real GitLab account.

## What Changes

Build this alongside `read-merge-request`, the first version of cairn.

- Start with one short guide for Claude Code and Codex. Point from a requested change to the spec, the code and a test.
- Run `./setup` once per worktree, a separate copy of the repository. Use `./check --quick` while editing and `./check` for everything. GitHub runs the same commands.
- Bring over the design tokens, the named values for colors and sizes. Adapt the contrast, keyboard and click tests as each screen arrives.
- As soon as cairn opens a link, use `create-verification-skill` to write and try one shared skill. This guide, `verify-cairn`, lets an agent drive the desktop app and save proof.
- Give each run its own fake GitLab and empty reading history. Use the same nine-file review for the first version and its tests.

This change is ready when Claude Code and Codex pass the checks in two fresh worktrees at once. Each marks a different file, restarts cairn and sees only its own mark. Both keep screenshots after closing. The same check passes on GitHub. Breaking the saved place makes it fail and name the expected file and line.

## Not in this change

- The design canvas, generated pages and old screenshots. They test a prototype.
- More skills until a task needs the same explanation twice. Writing a reading order already has its own change.
- A live GitLab test. The fake cannot prove that a real login works.
- Publishing installers, signing the app or installing updates. Decide who receives builds first. Before distribution, plan a separate release job with protected signing keys and a way to verify updates.

## Capabilities

### New Capabilities

- `agent-guidance` connects the shared instructions, specs and tests.
- `repository-checks` sets up a worktree and checks it locally and on GitHub.
- `desktop-verification` runs cairn safely and shows what happened.

### Modified Capabilities

None.

## Impact

- Codex reads `AGENTS.md`. Let [Claude Code import it](https://code.claude.com/docs/en/memory) with just `@AGENTS.md` in `CLAUDE.md`.
- Keep the skill in [the folder that Codex reads](https://developers.openai.com/codex/skills/) at `.agents/skills/verify-cairn/`. Use a relative folder link for [Claude Code](https://code.claude.com/docs/en/skills) at `.claude/skills/verify-cairn`. The OpenSpec skills work the same way, and edits stay in the current worktree.
- The repository is private. Keep routine checks on [lower-cost Linux machines](https://docs.github.com/en/billing/reference/actions-runner-pricing) where possible.
- Take `ds/project/tokens.json` from the design canvas as the single source. Port the checks in `keur-tokens.py`, `test/klik.mjs` and `test/thema.mjs`. Replace `check.sh`, which rebuilds prototype pages.
- The app needs a way to replace GitLab and its login during tests. Keep the real screens, request handling and storage.

## Open Questions

- Which computers must run the first version? Start with macOS, where the owner works. Add a full check for each other system before promising support.
- How should tests drive the window? cairn uses Electron, so try [Playwright’s experimental Electron controls](https://playwright.dev/docs/api/class-electron). First prove two windows can run independently, take screenshots and restart on GitHub. Choose the build tools, installer for dependencies and test libraries in the technical design.
