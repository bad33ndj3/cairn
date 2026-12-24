# cairn

A desktop app for reviewing GitLab.com merge requests on macOS.

Paste this to your coding agent, or [install it yourself](#install-on-macos):

```text
Install cairn: follow https://raw.githubusercontent.com/bad33ndj3/cairn/main/docs/install-for-agents.md
```

![A side-by-side diff. A scenario of the spec is pinned above the code, and a comment stands on the line that the reading order names](docs/screenshots/diff.png)

- See which merge requests need your review, which are blocked and which are ready to merge.
- Follow a numbered reading order written by the agent that opened the merge request. Each step explains what to check and why.
- Read the same edit once. Files of a step with the same change are one row and one page.
- Pin a line of the spec with `p`. It stays above the code while you check it.
- Read Markdown and diagrams as pages, then compare code inline or side by side. Comment on a line or on one part of a diagram.
- Find a file or words in all changed files with `Cmd+K`.
- Copy the link of a merge request or a comment, or the path of a file.
- Pick up where you left off or see just the changes since your last review, even after a rebase.
- Draft comments as you read, then send them together when you approve or request changes.

| Merge requests | Conversation and checks |
| --- | --- |
| [![Merge requests in groups: ready to merge, yours to fix, waiting for your review, waiting for others, and one line for updates from bots](docs/screenshots/home.png)](docs/screenshots/home.png) | [![The description and the threads, beside the first step of the reading order and the checks before a merge](docs/screenshots/review.png)](docs/screenshots/review.png) |

## Install on macOS

You need a Mac with Apple silicon, macOS 13 Ventura or later, and an account on GitLab.com.

1. Choose **About This Mac** in the Apple menu. If you see **Chip** with an Apple name, download [cairn for Apple silicon](https://github.com/bad33ndj3/cairn/releases/latest/download/cairn-mac-arm64.dmg). There is no cairn for a Mac with Intel.
2. Open the downloaded file and drag cairn to **Applications**.
3. Open cairn from **Applications**, not from the window with the download. cairn has no Apple developer certificate, so macOS blocks it the first time. Close the message with **Done**. Do not move cairn to the Trash.
4. Open **System Settings → Privacy & Security**, scroll down and choose **Open Anyway** beside cairn. Is it not there? Open cairn again first.

Do you prefer the terminal? After step 2, this does steps 3 and 4. It takes away the mark that macOS puts on a download, so macOS does not check cairn first. Only do this with a download from this page.

```sh
xattr -dr com.apple.quarantine /Applications/cairn.app && open /Applications/cairn.app
```

You allow cairn once. After that, cairn in **Applications** downloads new versions by itself and installs them when you quit.

Choose **Sign in with GitLab** and authorize cairn in your browser. GitLab asks to give cairn full access to its API: cairn reads your merge requests with it and sends what you choose to send. Open a merge request from the list or paste its GitLab.com link.

## Add the skill to your agent

Copy [`skills/reading-order/`](skills/reading-order/SKILL.md) into your coding agent’s skills folder. Your agent adds the reading order with its usual tool. The reading order is folded in the description, so on GitLab it is one line. To check a description locally with Node.js 22+, run `node skills/reading-order/reading-order.mjs <base-ref> <description.md>` from the branch under review.

## Build from source

On macOS, install Git 2+ and Node.js 22.20+ with npm. From the repository root, run `./setup && npm run mac`. Open `out/cairn.app` or use `npm start` for development. Local builds don’t auto-update.

## Development

See [AGENTS.md](AGENTS.md), the [feature map](.agents/skills/verify-cairn/features/README.md) and [verify-cairn](.agents/skills/verify-cairn/SKILL.md). Run `./check --quick` while editing and `./check` for the full suite.

## Credits

The Go gopher was designed by Renee French and is licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The file icons come from Material Icon Theme (MIT). See the [notice](src/renderer/file-icons/NOTICE.md).
