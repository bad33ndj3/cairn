# Design

## Context

There is no code yet. See `proposal.md` for the reason and the scope.

These facts shape the design:

- The hardest promise is in `reading-order`: after a restart, the same sentence stands at the same height.
- Version 1 sends only GET requests. So it uses the GitLab REST API: there every read is a GET, and cairn can check that in one place.
- All text in a merge request comes from other people and is not trusted.
- The change `agent-ready-repo` adds `./setup`, `./check` and the way to drive the real app with a fake GitLab. Build its first part together with task group 3.

## Goals / Non-Goals

**Goals:**

- Prove the hardest promise before building the screens.
- Keep the rules, such as the reading order and the place in a file, in plain functions that can be tested without a window.
- Keep GitLab behind one small interface, so GitHub can come later.

**Non-Goals:**

- Installers, signing and automatic updates.
- A design for writing to GitLab. `write-review` makes that.
- A plugin system, or support for more than one window.

## Decisions

### 1. Electron with React and TypeScript

Electron brings the same browser to every computer, so scrolling and text layout can be tested once. Tauri is smaller, but uses the browser of the operating system, and adds Rust as a second language. Tauri is the alternative if the prototype in task group 1 is too slow or too heavy.

Plain Vite builds the three parts below. The Vite plugin of Electron Forge is [still marked as experimental](https://www.electronforge.io/config/plugins/vite), so we do not depend on it. Choose a packaging tool when we start to distribute cairn.

### 2. Three parts with a narrow door between them

```text
main process       talks to glab, stores data, opens links
  │  a short list of typed functions, checked on both sides
preload            passes only those functions
  │
renderer           React screens, no file access, no network
```

```text
src/
├── main/        # GitLab, storage, window, image protocol
├── preload/     # the typed functions
├── shared/      # types and pure rules: reading order, places, comparing text
└── renderer/    # screens and components
design/tokens.json   # the only source of colors and sizes
```

The renderer runs in a sandbox with context isolation and a strict content security policy. The main process checks the sender of each message, blocks navigation and opens only `http` and `https` links in the browser. These are points of the [Electron security list](https://www.electronjs.org/docs/latest/tutorial/security).

The app and the images load through [custom protocols](https://www.electronjs.org/docs/latest/api/protocol) and not through `file://`.

### 3. `glab` makes the requests

The main process starts `glab api --hostname <host> --method GET --include <path>` for each request. cairn never asks for the token, so it cannot leak it. The alternative is to read the token from `glab` and call GitLab directly. That is faster, but then cairn handles the token.

- There is no shell in between, and every part of the path is encoded.
- The method is always set. [`glab` switches to POST](https://docs.gitlab.com/cli/api/) as soon as a field is added.
- `--include` returns the headers. cairn needs these for pages and for the waiting time after too many requests.
- At most six requests run at the same time.
- An app that starts from the Finder does not get the `PATH` of the terminal, so `glab` may seem to be missing. cairn asks the login shell for the `PATH` once, and then looks in the usual folders.

### 4. What cairn fetches

| Data | Request under `/projects/:id` |
| --- | --- |
| State, blockers, commits behind | [`merge_requests/:iid`](https://docs.gitlab.com/api/merge_requests/) with `include_diverged_commits_count` |
| Changed files | `merge_requests/:iid/diffs` |
| Comments | [`merge_requests/:iid/discussions`](https://docs.gitlab.com/api/discussions/) |
| Approvals and reviewers | [`merge_requests/:iid/approvals`](https://docs.gitlab.com/api/merge_request_approvals/) and `merge_requests/:iid/reviewers` |
| Commits | `merge_requests/:iid/commits` |
| Pipeline | `merge_requests/:iid/pipelines` and [`pipelines/:id/jobs`](https://docs.gitlab.com/api/jobs/) |
| Files in a folder | [`repository/tree`](https://docs.gitlab.com/api/repositories/) at a fixed commit |
| A whole file | [`repository/files/:path/raw`](https://docs.gitlab.com/api/repository_files/) at a fixed commit |

- Lists come in pages of 100. A list is complete only when its last page arrived. Until then, cairn never says that all files are viewed.
- GitLab reports `too_large` and `collapsed` files [since version 18.4](https://docs.gitlab.com/api/merge_requests/). On an older GitLab, a changed text file without a diff is treated the same way.
- GitLab calculates `detailed_merge_status` and conflicts in the background. While it says "checking", cairn says so and asks again a few times.
- One status names only one blocker. cairn combines it with the approvals, pipeline, threads and conflict to name them all.
- To know whether a path in a text exists, cairn lists its folder once per commit.
- Pictures of people load only from the GitLab host of the merge request. For another host, such as Gravatar, cairn shows the first letter. Otherwise that host sees what you read and when.

### 5. One model of a place

Comments, attention lines and "continue where you stopped" all use the same type.

```ts
type Place = {
  path: string
  side: 'old' | 'new'
  startLine: number
  endLine: number
  commit: string        // the version these lines belong to
}

type ReadingPlace = Place & {
  textOffset: number    // characters from the start of the block or line
  quote: string         // a few words around it
  top: number           // distance to the top of the window, in pixels
}
```

To return, cairn renders the file, finds the line, measures the text at `textOffset` and scrolls so it stands at `top`. A diagram or picture that loads later can push the text down. cairn then corrects the position until the user scrolls.

If the line changed, cairn looks for `quote` nearby. If that is gone too, it uses the nearest line that still exists and says that the text changed.

A percentage of the page is simpler, but is wrong after another text size, window width or theme.

### 6. Markdown keeps its line numbers

[remark](https://github.com/remarkjs/remark) reads the Markdown. It gives each part its line numbers, and these stay on the rendered blocks. So a block always knows which lines a comment belongs to.

- Raw HTML in the Markdown is shown as plain text and never runs. So the reader sees that something is there. HTML comments stay hidden, as in GitLab. The alternative, cleaning HTML, is easier to get wrong.
- Two versions are compared block by block. Equal blocks are matched first, then blocks that look alike, then the words inside them.
- For an OpenSpec change, requirements are matched by name with the current spec on the target branch. The same block comparison follows.
- Mermaid draws in a separate, sandboxed frame without network. Its level is [`strict`](https://mermaid.js.org/config/configuration.html). The result is shown as an image, so nothing in a diagram can run. A diagram gets a time limit and a size limit.
- Pictures from the repository load through the main process, at the same commit. A picture from another host loads only after a click.

### 7. A library for code diffs, behind our own component

[`@pierre/diffs`](https://diffs.com/docs) has side-by-side and inline layouts, wrapped lines, marked words, line selection and content between lines. It uses [Shiki](https://shiki.style/) for the colors. Building this ourselves costs weeks.

It stays behind one component of our own, `CodeDiff`. Only that file imports the library. The prototype must show that the keyboard, a screen reader and returning to a wrapped line work. If not, we build the rows ourselves and keep Shiki.

The diff of GitLab stays leading for line numbers, because comments depend on it. The whole files are fetched only when the user asks for more lines.

### 8. SQLite on the computer

SQLite is a database in one file. [Electron 45](https://www.electronjs.org/blog/electron-45-0) has Node 24 inside, and [Node 24 has SQLite](https://nodejs.org/docs/latest-v24.x/api/sqlite.html). We tried it in Electron 45.8.0 and it works. So there is no extra package to build. Node still calls it a release candidate, so only one file in `main/` uses it.

- **Content**: the last fetched version of a merge request, with the time. A new version replaces the old one only after it arrived completely, or after the missing parts are marked.
- **Progress**: viewed files and the reading place. This is never removed by a refresh.
- **Settings**: theme, text size, file list and code layout.

The key is the host, project and number of the merge request, plus the account.

A viewed mark stores a fingerprint of the added and removed lines. After a rebase without changes, the fingerprint is the same and the mark stays. For a file without a diff, the ids of the old and new file are used.

The content is code of a company, so the folder is readable only for the user. cairn keeps the content of the last 20 merge requests. Progress stays longer, because it contains no code apart from a short quote.

JSON files are simpler, but can break when cairn stops while writing.

### 9. Tokens become CSS

A small script turns `design/tokens.json` into CSS variables, colors for Shiki and colors for Mermaid. The file comes from the design canvas. The same script checks that each theme is complete and that the contrast is high enough. A lint rule refuses loose colors and sizes in components.

### 10. Tests

- **Rules** in `shared/`: small tests with Vitest.
- **GitLab**: the real code with a fake `glab` that gives recorded, invented answers. It fails on every request that is not GET.
- **The app**: Playwright drives the real Electron window. Its [Electron support is experimental](https://playwright.dev/docs/api/class-electron), so it also has to prove itself in task group 1.
- **Screen reader**: by hand with VoiceOver, at the end of each group with a new reading view.

## Risks / Trade-offs

- [The diff library is wrong for a keyboard or a screen reader] → Test this in the prototype. Only `CodeDiff` knows the library.
- [Starting `glab` for each request is slow] → Measure it in group 3 with 87 files. Fetch whole files only when they are opened.
- [Text moves after it was restored] → Correct the position until the user scrolls, and test with a diagram that loads late.
- [Electron needs frequent security updates] → Follow a [supported version](https://www.electronjs.org/docs/latest/tutorial/electron-timelines). Plan automatic updates before others use cairn.
- [SQLite in Node is a release candidate] → Only one file uses it. `better-sqlite3` can replace it, but has to be built for each Electron version.
- [Mermaid 13 is brand new] → Fix the exact version. An error shows the source and leaves the rest of the page alone.
- [Code of a company stays on the computer] → Keep 20 merge requests, only readable for the user. cairn does not encrypt it and depends on the disk encryption of the computer.
- [A fingerprint ignores where the lines stand] → The same lines in another place keep their viewed mark. This is accepted, because the change itself was read.

## Open Questions

- How much memory and start time is acceptable? Advice: measure the prototype first and then fix a limit in `./check`.
- Which computers after macOS? Advice: Linux first, because the routine checks already run there.
