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

Electron brings the same browser to every computer, so scrolling and text layout can be tested once. Tauri is smaller, but uses the browser of the operating system, and adds Rust as a second language. Tauri is the alternative if the prototype in task group 1 is too slow or too heavy. It was not too slow: see [Prototype results](#prototype-results).

Plain Vite builds the three parts below. The Vite plugin of Electron Forge is [still marked as experimental](https://www.electronforge.io/config/plugins/vite), so we do not depend on it. Choose a packaging tool when we start to distribute cairn.

### 2. Three parts with a narrow door between them

```text
main process       talks to GitLab, stores data, opens links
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

Two things the prototype taught us:

- The preload is built as CommonJS, the older module format of Node. [A preload in the sandbox cannot use ESM](https://www.electronjs.org/docs/latest/tutorial/esm), the newer format.
- The protocol reads its files with `fs`. `net.fetch` with a `file://` address goes through the same filter that blocks outside requests, so it was refused too.

### 3. cairn signs in by itself on gitlab.com

The first plan was to let `glab` make every request, so cairn never had a token. We changed that: nobody should need a command line tool to read a merge request, and starting a program for each request is slow. The price is that cairn now holds tokens itself.

One function sends a request: host, method, path and body go in, and status, headers and body come out. The rest of cairn does not know who sends it. At most six requests run at the same time.

**gitlab.com: the login of cairn.** This is [OAuth with PKCE](https://docs.gitlab.com/api/oauth2/), for an application without a secret.

- The browser asks for the password. cairn listens on `http://127.0.0.1:47823/callback`, only while signing in and for at most five minutes. It takes one answer, and only with the right `state`.
- The scope is `api`. cairn needs it to place comments.
- Only the main process has the tokens. They go only to `https://gitlab.com`. cairn does not follow a redirect to another host.
- `safeStorage` of Electron encrypts them, with a key in the keychain. Without a safe place, cairn keeps them in memory only.
- The access token lasts two hours. A refresh replaces both tokens, so only one refresh runs at a time, and the new pair is stored before it is used.

**Other hosts: `glab`.** An application on gitlab.com does not work on another GitLab. There the main process starts `glab api --hostname <host> --method <method> --include <path>`. cairn never asks for the token. `glab` also does gitlab.com when the client id is empty (`CAIRN_CLIENT_ID=`).

- There is no shell in between, and every part of the path is encoded.
- The method is always set. [`glab` switches to POST](https://docs.gitlab.com/cli/api/) as soon as a field is added.
- `--include` returns the headers. cairn needs these for pages and for the waiting time after too many requests.
- An app that starts from the Finder does not get the `PATH` of the terminal, so `glab` may seem to be missing. cairn asks the login shell for the `PATH` once, and then looks in the usual folders.

The change `remove-glab` takes `glab` out of cairn. Then cairn works with gitlab.com only, and other GitLab servers come later through OAuth.

### 4. What cairn fetches

| Data | Request under `/projects/:id` |
| --- | --- |
| State, blockers, commits behind | [`merge_requests/:iid`](https://docs.gitlab.com/api/merge_requests/) with `include_diverged_commits_count` |
| Changed files | `merge_requests/:iid/diffs` |
| Comments | [`merge_requests/:iid/discussions`](https://docs.gitlab.com/api/discussions/) |
| Approvals and reviewers | [`merge_requests/:iid/approvals`](https://docs.gitlab.com/api/merge_request_approvals/) and `merge_requests/:iid/reviewers` |
| Commits, only when the reading order is for another commit | `merge_requests/:iid/commits` |
| Pipeline | `merge_requests/:iid/pipelines` and [`pipelines/:id/jobs`](https://docs.gitlab.com/api/jobs/) |
| Last commit of the target branch | [`repository/branches/:branch`](https://docs.gitlab.com/api/branches/) |
| Files in a folder | [`repository/tree`](https://docs.gitlab.com/api/repositories/) at a fixed commit |
| A whole file | [`repository/files/:path/raw`](https://docs.gitlab.com/api/repository_files/) at a fixed commit |

- Lists come in pages of 100. A list is complete only when its last page arrived. Until then, cairn never says that all files are viewed.
- GitLab reports `too_large` and `collapsed` files [since version 18.4](https://docs.gitlab.com/api/merge_requests/). On an older GitLab, a changed text file without a diff is treated the same way.
- GitLab calculates `detailed_merge_status` and conflicts in the background. While it says "checking", cairn says so and asks again a few times.
- One status names only one blocker. cairn combines it with the approvals, pipeline, threads and conflict to name them all.
- To know whether a path in a text exists, cairn lists its folder once per commit. It starts at the top folder, so a folder that does not exist is never asked for.
- Pictures of people load only from the GitLab host of the merge request. For another host, such as Gravatar, cairn shows the first letter. Otherwise that host sees what you read and when.
  - GitLab gives the address of the picture with every person in the answers above, so knowing it costs no request. The main process reads the address. A screen asks by the number of the person and gets data, never an address.
  - An uploaded picture on gitlab.com is public: it comes without a login, without a redirect, and at most 200 KB ([its controller](https://gitlab.com/gitlab-org/gitlab/-/blob/master/app/controllers/uploads_controller.rb), tried on 24 December 2026). So the login never goes along, cairn follows no redirect, and asks for `width=64`, which GitLab makes small itself.
  - Only `https://gitlab.com/uploads/-/system/user/avatar/…` counts. The first bytes must be of a PNG, JPEG, GIF or WebP.
  - One request for each person that is on the screen, two at once, when nobody else asks GitLab anything. Not again for a day. Without an answer or after "too many requests", all pictures wait at least 5 minutes.
  - The pictures stand in the table `face`, for at most 1,000 people. They go when the user signs out.
  - The picture of a commit is not there: GitLab gives only the name and the mail address of its author.

#### Looking for news

GitLab can only tell a server that something changed, and cairn has none. So cairn looks by itself, with two small requests:

```text
every 30 s, window can be seen
  GET merge_requests/:iid                                    state, commit, pipeline, number of comments
  GET …/notes?order_by=updated_at&sort=desc&per_page=1       the last change in a comment
        │
        ├─ the same as before ──▶ only the time on the screen changes
        └─ different ───────────▶ fetch the whole merge request, still only reading
```

`updated_at` of the merge request is not enough. We measured this on gitlab.com on 17 December 2026:

| What happened | `updated_at` of the merge request | The newest comment |
| --- | --- | --- |
| New thread | changes | changes |
| Answer or changed comment | sometimes | changes |
| Resolved or opened again | no | changes |
| Approved | changes | changes, a few seconds later |
| Approval taken back, changes requested | no | changes |
| Pipeline | no, but the state is in the answer | no |
| An old comment deleted | no, but the number is in the answer | no |

- **Cost.** Without news, an hour costs 240 requests: 120 looks of about 5 kB. A new comment costs about 7 more. GitLab.com allows 2000 in a minute.
- **Nothing is written.** Before, a refresh on focus also gave GitLab the pending comments it did not have. Now only an action of the user does that. Otherwise text could leave this computer while nobody is looking.
- **The user goes first.** A look does not wait in the line of things to send, and nothing waits for a look. When the user sent something in the meantime, cairn throws the answer of the look away. It could be older than what is on the screen.
- **Nothing moves.** Parts that did not change stay the same objects, so React does not draw them again. The keeper of section 5 holds the text or the field at its height.
- **Trouble.** The wait doubles after each failure, up to five minutes. `Retry-After` of GitLab comes first. The header says it in a few words. Only a problem with the login gets a message above the page, because the user has to do something.
- **A new commit.** New comments, answers and approvals still come in. Files, description and pipeline stay those of the version on the screen.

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

One small part does this for Markdown and for code. It holds one piece of text at one height, and only the user can move it. The diff library draws a moment after the scroll. So cairn reads the place in a diff only after that draw.

If the line changed, cairn looks for `quote` nearby. If that is gone too, it uses the nearest line that still exists and says that the text changed.

A percentage of the page is simpler, but is wrong after another text size, window width or theme.

### 6. Markdown keeps its line numbers

[remark](https://github.com/remarkjs/remark) reads the Markdown. It gives each part its line numbers, and these stay on the rendered blocks. So a block always knows which lines a comment belongs to.

- Raw HTML in the Markdown is shown as plain text and never runs. So the reader sees that something is there. HTML comments stay hidden, as in GitLab, except on the page of a changed file: see `odd-text`. A description and a comment lay out a fixed list of tags: see `html-in-comments`. The alternative, cleaning HTML, is easier to get wrong.
- Two versions are compared block by block. Equal blocks are matched first, then blocks that look alike, then the words inside them.
- For an OpenSpec change, requirements are matched by name with the current spec on the target branch. The same block comparison follows. The current spec comes from the last commit of the target branch at the last refresh. For a merged or closed merge request it comes from `start_sha`.
- Text of the current spec has no lines in the changed file. A comment on it goes to the name of its requirement, with the words as quote.
- Mermaid draws in a separate, sandboxed frame without network. Its level is [`strict`](https://mermaid.js.org/config/configuration.html). The result is shown as an image, so nothing in a diagram can run. A diagram gets a time limit and a size limit.
- Pictures from the repository load through the main process, at the same commit. A picture from another host loads only after a click.

### 7. A library for code diffs, behind our own component

[`@pierre/diffs`](https://diffs.com/docs) has side-by-side and inline layouts, wrapped lines, marked words, line selection and content between lines. It uses [Shiki](https://shiki.style/) for the colors. Building this ourselves costs weeks.

It stays behind one component of our own, `CodeDiff`. Only that file imports the library. The prototype must show that the keyboard, a screen reader and returning to a wrapped line work. If not, we build the rows ourselves and keep Shiki.

The prototype shows that returning to a wrapped line works, and that the keyboard works after we add it. VoiceOver itself still needs a person. `CodeDiff` has to add or set these things, because version 1.7.3 does not do them for us:

- **Keyboard and names.** The rows have no role, no name, no Tab stop and no arrow keys. `CodeDiff` adds them to each row the library draws.
- **Focus.** The library replaces rows when colors arrive and removes rows that scroll away. The focus then falls out of the diff. `CodeDiff` gives it back.
- **Order of lines.** By default the library puts changed lines that look alike next to each other. The order is then not the order of GitLab. [`disableLineMatching`](https://diffs.com/docs) turns this off.
- **Wrapped text.** It starts at the left edge. Starting at the indentation needs our own CSS through [`unsafeCSS`](https://diffs.com/docs). The documentation advises to check the row heights with `__devOnlyValidateItemHeights` after such a change. Do that in group 8.

All this depends on the HTML that the library makes, and that can change in any version. So fix the exact version, and run the tests for keyboard, names and place before each update.

The diff of GitLab stays leading for line numbers, because comments depend on it. The whole files are fetched only when the user asks for more lines.

### 8. SQLite on the computer

SQLite is a database in one file. [Electron 45](https://www.electronjs.org/blog/electron-45-0) has Node 24 inside, and [Node 24 has SQLite](https://nodejs.org/docs/latest-v24.x/api/sqlite.html). We tried it in Electron 45.8.0 and it works. So there is no extra package to build. Node still calls it a release candidate, so only one file in `main/` uses it.

- **Content**: the last fetched version of a merge request, with the time. A new version replaces the old one only after it arrived completely, or after the missing parts are marked.
- **Progress**: viewed files and the reading place. This is never removed by a refresh.
- **Settings**: theme, text size, file list and code layout.

The key is the host, project and number of the merge request, plus the account.

A viewed mark stores a fingerprint of the added and removed lines. After a rebase without changes, the fingerprint is the same and the mark stays. For a file without a diff, such as a picture, cairn uses a fingerprint of the old and new content. GitLab gives no ids of files in its list of changes.

The content is code of a company, so the folder is readable only for the user. cairn keeps the content of the last 20 merge requests. Progress stays longer, because it contains no code apart from a short quote.

JSON files are simpler, but can break when cairn stops while writing.

### 9. Tokens become CSS

A small script turns `design/tokens.json` into CSS variables, colors for Shiki and colors for Mermaid. The file comes from the design canvas. The same script checks that each theme is complete and that the contrast is high enough. A lint rule refuses loose colors and sizes in components.

### 10. Tests

- **Rules** in `shared/`: small tests with Vitest.
- **GitLab**: the real code with a fake `glab` and a fake sign-in that give recorded, invented answers. It fails on every request that is not GET.
- **The app**: Playwright drives the real Electron window. Its [Electron support is experimental](https://playwright.dev/docs/api/class-electron), so it also has to prove itself in task group 1.
- **Screen reader**: by hand with VoiceOver, at the end of each group with a new reading view.

## Risks / Trade-offs

- [The diff library is wrong for a keyboard or a screen reader] → The keyboard works in the prototype, with our own code around the library. VoiceOver is not tried yet. Only `CodeDiff` knows the library.
- [An update of the diff library breaks our code around it] → Fix the exact version. Tests check the keyboard, the names of the rows and the place.
- [A very large diff uses about 1 GB of memory while scrolling] → This is memory that can be freed: 371 MB was left after a forced cleanup. Set a limit in `./check`.
- [cairn holds tokens that can write to every project of the user] → Only one file has them. They are encrypted on disk, and tests look for them in the screens, the log and all stored files.
- [Another program on the computer listens on port 47823 first] → It gets a code that is useless without the PKCE verifier. cairn says that the port is in use.
- [A crash just after a refresh loses the new tokens] → The user signs in again. Text that was not sent is stored apart from the login.
- [A resolved or deleted comment is missed] → The look sees the newest change and the number of comments. When one comment is deleted and another is made between two looks, the new one is the newest change. So this is seen too.
- [After a restart without internet, the time is older than the last look] → Only a fetch of the whole merge request is stored. The content is the same, so the time is careful and not wrong.
- [Starting `glab` for each request is slow] → Measure it in group 3 with 87 files. Fetch whole files only when they are opened.
- [Text moves after it was restored] → Correct the position until the user scrolls, and test with a diagram that loads late.
- [Electron needs frequent security updates] → Follow a [supported version](https://www.electronjs.org/docs/latest/tutorial/electron-timelines). Plan automatic updates before others use cairn.
- [SQLite in Node is a release candidate] → Only one file uses it. `better-sqlite3` can replace it, but has to be built for each Electron version.
- [Mermaid 13 is brand new] → Fix the exact version. An error shows the source and leaves the rest of the page alone.
- [Code of a company stays on the computer] → Keep 20 merge requests, only readable for the user. cairn does not encrypt it and depends on the disk encryption of the computer.
- [A fingerprint ignores where the lines stand] → The same lines in another place keep their viewed mark. This is accepted, because the change itself was read.

## Open Questions

- How much memory and start time is acceptable? The prototype is measured now. Advice for the limits in `./check`, on a computer like the one below: text on screen within 1 second (median), at most 400 MB for a normal file, at most 1.5 GB for 50,000 lines, and no frame longer than 50 ms.
- Do we continue with Electron and `@pierre/diffs`? Advice: yes, if the VoiceOver check passes. See [The choice](#the-choice).
- Which computers after macOS? Advice: Linux first, because the routine checks already run there.

## Prototype results

The code is in `prototype/` and may be thrown away. Measured on 17 December 2026.

### How we measured

- **Computer**: MacBook with Apple M1 Pro, 10 cores, 32 GB, macOS 27.2.1, on power, screen of 120 Hz. Other programs were running too (load about 4).
- **Versions**: Electron 45.8.1 (Chrome 156, Node 24.24.0), React 19.3.1, Vite 8.4.4, `@pierre/diffs` 1.7.3, Mermaid 13.0.0.
- **Build**: a packaged production build, not signed and not installed. Each start is a new process.
- **Repeat**: `npm run measure` in `prototype/`. It writes `out/numbers.json`.

The big diff is an invented file with exactly 50,000 lines in 1,000 changed parts.

### Start time

From starting the process until the content is drawn.

| Opens with | Median | Fastest | Slowest | Starts |
| --- | --- | --- | --- | --- |
| Markdown | 375 ms | 361 ms | 1,946 ms | 15 |
| Small code diff | 409 ms | 378 ms | 435 ms | 15 |
| Diff of 50,000 lines | 440 ms | 426 ms | 523 ms | 7 |

The slowest start is the very first one after packaging. It took about 2 seconds in two separate measurements. We did not find out why.

The text of the big diff is there at once. Its colors come about 3 seconds later.

### Memory

All processes of the app together. "Real use" counts shared memory once (the macOS tool `footprint`). "Sum" adds the processes as Electron reports them, so it counts shared memory more than once.

| State | Real use | Sum |
| --- | --- | --- |
| Markdown with a diagram | 216 MB | 564 MB |
| Small code diff | 242 MB | 609 MB |
| 50,000 lines, just opened, inline | 617 MB | 910 MB |
| 50,000 lines, after scrolling, inline | 1,035 MB | 1,300 MB |
| 50,000 lines, just opened, side by side | 624 MB | 916 MB |
| 50,000 lines, after scrolling, side by side | 773 MB | 1,068 MB |

A separate check, inline, shows that this is not a leak. It ran on the build just before the last change to `CodeDiff`, the indentation of wrapped text: 1,093 MB after the first scroll, 743 MB after three times up and down, and 371 MB after a forced cleanup.

### Scrolling in 50,000 lines

Time per frame. The screen shows a new frame every 8.3 ms. "95%" means that 95 of 100 frames were this fast or faster.

| Layout | How | Median | 95% | 99% | Longest |
| --- | --- | --- | --- | --- | --- |
| Inline | steady | 8.3 ms | 10.0 ms | 10.4 ms | 18.3 ms |
| Inline | very fast | 10.0 ms | 25.0 ms | 26.7 ms | 35.0 ms |
| Inline | jumps | 8.3 ms | 10.3 ms | 17.1 ms | 17.2 ms |
| Side by side | steady | 8.4 ms | 16.7 ms | 18.1 ms | 25.1 ms |
| Side by side | very fast | 23.5 ms | 33.3 ms | 34.3 ms | 35.3 ms |
| Side by side | jumps | 8.3 ms | 24.4 ms | 26.7 ms | 33.3 ms |

No frame took more than 50 ms. Very fast scrolling side by side is clearly less smooth: about 40 frames per second.

The test scrolled through 98% of the inline diff and 78% of the side-by-side diff.

### Size

The app is 272 MB on disk. Our own code and its libraries are 20 MB of that. The rest is Electron.

### Place and keyboard

- After a real restart without internet, a sentence and a wrapped code line came back within 0.1 pixel. The limit was 2 pixels. We did not turn off the internet: the app could not look up any outside address, and it asked for none. This also held below a late diagram, in another window width, in the other layout, and near line 32,000 of the big diff.
- Ten rounds from sentence to code and back, with a restart in each round, gave 0.00 pixels of difference.
- One Tab enters the diff and the arrow keys visit every line. The accessibility tree, which is what a screen reader gets from the app, names a line for example "Removed, old line 3" or "Added, line 3".

### Not tested

- VoiceOver itself. `tasks.md` has the steps at 1.5.
- Another computer, Linux, or a signed and installed app.
- A diff from a real GitLab. There were two invented diffs.
- A text that changed after the place was saved. `quote` is stored, but not used yet.
- Whether old lines stay visible for a moment during very fast scrolling.
- Scrolling when the colors are made without a separate worker.

### The choice

Advice: **continue with Electron and `@pierre/diffs`, behind `CodeDiff`**, on the condition that a person does the VoiceOver check of task 1.5. The user decides.

- The hardest promise holds, with a lot of room.
- Start and scrolling are fast enough, also with 50,000 lines. So there is no reason to take on Tauri and Rust.
- The library misses the keyboard and names for a screen reader, but we could add them in one file. In the prototype `CodeDiff` is about 350 lines, with the place included. Building the rows ourselves would need this same code, and the rest of the library too.

If VoiceOver does not read the rows well, and that cannot be fixed in `CodeDiff`, build the rows ourselves and keep Shiki. Electron can stay in that case.
