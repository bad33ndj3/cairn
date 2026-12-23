# Proposal

## Why

Reviewing a merge request in GitLab is hard work. Files are listed by name, not by importance, and Markdown changes are shown as raw text. We want to read a merge request in the right order, in a comfortable view.

## What Changes

This is the first version of cairn. It can only read.

- Start on a small start screen: paste a link, or pick a merge request you opened before.
- Sign in to gitlab.com in the browser. For another GitLab, use the login of `glab`, the GitLab command line tool.
- Open a merge request on the conversation: the description first, then all comments, with the reviewers and the pipeline on the side.
- Walk through the files in a reading order that stands in the merge request description.
- Without such an order, cairn makes one: OpenSpec files first, then the other files.
- Read Markdown as a rendered page, including Mermaid diagrams. A bar in the margin shows what changed.
- Read an OpenSpec change compared with the current spec, so a changed requirement shows only what is different.
- Read code as a side-by-side or inline diff with syntax colors.
- Mark files as viewed. Stop halfway, come back later, and continue at the same sentence or line.
- Choose a dark, light or OLED theme and a text size. All colors and sizes come from one set of design tokens.

This version is ready when one review of nine files, interrupted at every file, never loses the place and never marks a file that was not viewed.

Not in this change. These parts have their own change, in this build order:

1. `write-review`: placing, answering and resolving comments, private comments until you send them, and approving or requesting changes.
2. `return-to-review`: what changed since your review, and what happened to your question after a new commit.
3. `finish-merge-request`: merging, pipelines with job logs, commits, and editing your own merge request.
4. `merge-request-overview`: the full list of merge requests, settings and the first setup.

`reading-order-skill` teaches an agent to write the reading order. It comes first: build it as soon as cairn can read the format, before the screens of this change. Then there are real reading orders to test with.

Not planned yet:

- The link between a requirement and its code. It is not decided yet where that link comes from.
- GitHub.

## Capabilities

### New Capabilities

- `start-and-connection`: the start screen, signing in, refreshing, and what happens when GitLab does not answer.
- `merge-request-conversation`: reading the description, comments, reviewers and pipeline.
- `reading-order`: the order and importance of files, and which files you have viewed.
- `markdown-view`: reading changed Markdown files as a rendered page, and comparing OpenSpec changes.
- `code-diff`: reading changed code files as a diff.
- `appearance`: themes, text size, design tokens and keyboard use.

### Modified Capabilities

None.

## Impact

- New desktop app, built with Electron, React and TypeScript. There is no existing code.
- Electron brings its own browser, so a page looks and scrolls the same on every computer. The price is a larger app and frequent security updates.
- The first task is a small prototype: go from a sentence to code, go back, restart without internet, and land on the same sentence. If it is too slow or too heavy, Tauri is the alternative.
- Reads from the GitLab API with the access of the user. cairn sends only read requests. The login allows more, so cairn itself must guard this.
- Reading progress, recent merge requests and settings are stored on the user's own computer.
- The reading order block in the description becomes a fixed format. The skill will depend on it later.
