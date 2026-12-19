<img src="assets/icon.svg" width="64" height="64" alt="">

# cairn

A desktop app to review a GitLab merge request. It shows Markdown files as pages and code files as a diff, also large files that GitLab hides.

![cairn shows the design document of a merge request as a page, with its diagram, next to the list of changed files](assets/screenshot.png)

## Start

For development on macOS, install Git 2 or later and Node 22.20 or newer with npm.

```bash
./setup
npm start
```

Click "Sign in with GitLab" and allow cairn in your browser. cairn stores this login encrypted on your computer. Then paste a link to a merge request. Text that you did not send stays on your computer, also after a restart.

"Add to review" keeps a comment pending. Only you can see it, in cairn and as a draft in GitLab. "Finish review" shows all pending comments and sends them together, with Comment, Approve or Request changes. "Send now" sends one comment at once.

Cmd+F, or Ctrl+F on Linux, finds text on the page you see, also in folded text and in lines that are not shown.

Cmd+K, or Ctrl+K on Linux, searches anything: an action, a recent merge request, a changed file, or words in all changed files. Choose a line and it opens with the Cmd+F bar on the same words.

After new commits, cairn says how many there are since your last review. "Since your review" shows only those changes, also after a rebase. A thread shows its lines as they were and as they are now, and "Next thread" goes to the next thread of yours with an answer or changed lines.

An open merge request stays up to date. While you can see the window, cairn looks every 30 seconds for comments, answers, approvals and the pipeline. It only reads then, and what you read or type stays at its place. A new commit does not change the open file. cairn says that there is a newer version, and you choose when to see it.

cairn works with gitlab.com only for now. A link to another GitLab server shows a message, and no request goes out for it. Other GitLab servers come later.

Run `./check --quick` while editing. Run `./check` for the full check, including hidden windows with an invented GitLab. See [verify-cairn](.agents/skills/verify-cairn/SKILL.md) for individual tests and screenshots.

## Mac app

To open cairn from the Dock, like other apps, make `cairn.app` for your Mac (Apple silicon):

```bash
npm run mac
```

This takes about 10 seconds and makes `out/cairn.app`. The app is about 270 MB. Install it, and open it, with:

```bash
rm -rf /Applications/cairn.app && ditto out/cairn.app /Applications/cairn.app && open /Applications/cairn.app
```

Then drag it from the Dock to keep it there. Run both commands again after you change cairn.

- The app uses the same data as `npm start`: your stored reviews and pending comments stay. Do not run both at the same time. A second start only brings the open window forward.
- The login is encrypted with a key in your login keychain. macOS's own `security` tool keeps that key, so a new build reads it without a question. Any program that you run can read it too, as with GitHub CLI. A login from an older cairn moves there once by itself. If the login cannot be read, cairn asks you to sign in again. Your reviews and pending comments stay.
- The app has no certificate, only a local signature. It is for your own Mac.
- Finder gives an app a short `PATH`. That does not matter: cairn needs no other program to talk to GitLab.
- `npm run test:mac` builds the app and tests it. The other tests do not need it.

## Updates

A release from the [release page](https://github.com/bad33ndj3/cairn/releases) updates itself. A build from `npm run mac` or `npm start` never looks for updates.

### First install

cairn has no certificate from Apple, so macOS blocks the first download once.

1. Download `cairn-<version>-darwin-arm64.zip` from the [release page](https://github.com/bad33ndj3/cairn/releases), for a Mac with Apple silicon. Open the zip if your browser did not.
2. Move `cairn.app` to `/Applications` before you open it. Only the app in `/Applications` gets updates.
3. Open it. macOS says that it could not check cairn, and does not open it. Choose "Done".
4. Open System Settings, Privacy & Security. Under Security, choose "Open Anyway" next to cairn, and confirm with your password.

You do this once. Later versions arrive through the updater and open without a question.

### How updates work

- cairn looks one minute after it starts, and then every six hours. "Check for Updates…" in the cairn menu looks at once.
- A new version downloads quietly. Then a line in the corner says it is ready, with "Restart now".
- cairn never restarts by itself. When you quit, the new version takes the place of the old one in `/Applications`. "Restart now" does the same and opens cairn again.
- Your stored reviews, pending comments and the text you typed stay.
- Only the app in `/Applications` gets updates. A copy in Downloads or elsewhere does not, and "Check for Updates…" says so.
- cairn checks the size and checksum of the download, and the signature of the app inside, before it installs anything. The request goes to `github.com` only, without your login or any review.

## Reading order

An author can say what to read first and why, in a block at the end of the description. cairn shows the files in that order, with the reasons. Without a block, cairn puts OpenSpec files first.

The skill in [`skills/reading-order/`](skills/reading-order/SKILL.md) lets a coding agent write this block. It is for the agent that makes a merge request in another project, so it is not linked in this repository. To use it, copy that folder to the skills folder of your agent. It needs `glab` with a login. `npm run build` makes its script from `src/skill/` again. Commit the result too.

## How we work

Every change starts as an [OpenSpec](https://github.com/Fission-AI/OpenSpec) proposal in `openspec/changes/`. OpenSpec keeps proposals, specs and tasks as Markdown files in the repository. Setup installs the locked version locally:

```bash
./node_modules/.bin/openspec validate --all --strict
```

The skills for coding agents are in `.agents/skills/`. Claude Code finds them through links in `.claude/skills/`.
