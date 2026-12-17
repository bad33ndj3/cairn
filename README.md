<img src="assets/icon.svg" width="64" height="64" alt="">

# cairn

Created in [T3 Code](https://t3.codes).

A desktop app to review a GitLab merge request. It shows Markdown files as pages and code files as a diff, also large files that GitLab hides.

## Start

For development on macOS, install Git 2 or later and Node 22.20 or newer with npm.

```bash
./setup
npm start
```

Click "Sign in with GitLab" and allow cairn in your browser. cairn stores this login encrypted on your computer. Then paste a link to a merge request. Text that you did not send stays on your computer, also after a restart.

"Add to review" keeps a comment pending. Only you can see it, in cairn and as a draft in GitLab. "Finish review" shows all pending comments and sends them together, with Comment, Approve or Request changes. "Send now" sends one comment at once.

For a GitLab other than gitlab.com, cairn uses the login of [`glab`](https://docs.gitlab.com/cli/). To use `glab` for gitlab.com too, start with `CAIRN_CLIENT_ID= npm start`.

Run `./check --quick` while editing. Run `./check` for the full check, including hidden windows with an invented GitLab. See [verify-cairn](.agents/skills/verify-cairn/SKILL.md) for individual tests and screenshots.

## Reading order

An author can say what to read first and why, in a block at the end of the description. cairn shows the files in that order, with the reasons. Without a block, cairn puts OpenSpec files first.

The skill in [`skills/reading-order/`](skills/reading-order/SKILL.md) lets a coding agent write this block. It is for the agent that makes a merge request in another project, so it is not linked in this repository. To use it, copy that folder to the skills folder of your agent. It needs `glab` with a login. `npm run build` makes its script from `src/skill/` again. Commit the result too.

## How we work

Every change starts as an [OpenSpec](https://github.com/Fission-AI/OpenSpec) proposal in `openspec/changes/`. OpenSpec keeps proposals, specs and tasks as Markdown files in the repository. Setup installs the locked version locally:

```bash
./node_modules/.bin/openspec validate --all --strict
```

The skills for coding agents are in `.agents/skills/`. Claude Code finds them through links in `.claude/skills/`.
