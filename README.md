<img src="assets/icon.svg" width="64" height="64" alt="">

# cairn

Created in [T3 Code](https://t3.codes).

A desktop app to review a GitLab merge request. It shows Markdown files as pages and code files as a diff, also large files that GitLab hides.

## Start

You need Node 22.13 or newer.

```bash
npm install
npm start
```

Click "Sign in with GitLab" and allow cairn in your browser. cairn stores this login encrypted on your computer. Then paste a link to a merge request. Text that you did not send stays on your computer, also after a restart.

"Add to review" keeps a comment pending. Only you can see it, in cairn and as a draft in GitLab. "Finish review" shows all pending comments and sends them together, with Comment, Approve or Request changes. "Send now" sends one comment at once.

After new commits, cairn says how many there are since your last review. "Since your review" shows only those changes, also after a rebase. A thread shows its lines as they were and as they are now, and "Next thread" goes to the next thread of yours with an answer or changed lines.

An open merge request stays up to date. While you can see the window, cairn looks every 30 seconds for comments, answers, approvals and the pipeline. It only reads then, and what you read or type stays at its place. A new commit does not change the open file. cairn says that there is a newer version, and you choose when to see it.

For a GitLab other than gitlab.com, cairn uses the login of [`glab`](https://docs.gitlab.com/cli/). To use `glab` for gitlab.com too, start with `CAIRN_CLIENT_ID= npm start`.

`npm test` runs all tests with an invented GitLab. `npm run types` checks the types.

## Reading order

An author can say what to read first and why, in a block at the end of the description. cairn shows the files in that order, with the reasons. Without a block, cairn puts OpenSpec files first.

The skill in [`skills/reading-order/`](skills/reading-order/SKILL.md) lets a coding agent write this block. It is for the agent that makes a merge request in another project, so it is not linked in this repository. To use it, copy that folder to the skills folder of your agent. It needs `glab` with a login. `npm run build` makes its script from `src/skill/` again. Commit the result too.

## How we work

Every change starts as an [OpenSpec](https://github.com/Fission-AI/OpenSpec) proposal in `openspec/changes/`. OpenSpec keeps proposals, specs and tasks as Markdown files in the repository. Use version 2.4.1 or newer:

```bash
npm install -g @fission-ai/openspec@2.4.1
openspec validate --all --strict
```

The skills for coding agents are in `.agents/skills/`. Claude Code finds them through links in `.claude/skills/`.
