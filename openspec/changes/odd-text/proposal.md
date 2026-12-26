# Proposal

## Why

The text of a merge request comes from other people, and it can be odd: with comments that GitLab hides, with a name that is also a word of JavaScript, or simply very long. cairn shows such a text to somebody who has to decide about it. So every word of a change is on the page, and the window keeps working.

## What Changes

- The page of a changed Markdown file shows what GitLab hides, muted and with the words "Hidden in GitLab". That includes the address of a picture that is not loaded, and of a link without words.
- "Show old text" also shows that the address of a link or a picture changed.
- A part of a text that is too deep, or that has too many signs or lines, shows as it was written. The rest of the text is laid out as always.
- When a text still cannot be drawn, only that text says so, and shows its words. When the window cannot be drawn, it says so, and has a way back to the list.
- A job log, a specification and the settings above a file take a time that grows with their length only.
- A file, a status or a language can have any name, also one that is a word of JavaScript.

Not in this change:

- The page of a file that the merge request does not change, a description and a comment. What GitLab hides stays hidden there.
- Characters without a shape, such as a space without width.
- A shorter time for a very long text with a normal form. The time grows with its length, so a text of a megabyte takes some seconds, and up to about eight when it is nothing but very short list items.
- Settings inside a diagram, apart from its comments. The code view of the file has its whole source.

It is ready when each scenario below has a test that passes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `markdown-view`: what GitLab hides, and what is too much to lay out.
- `states-and-failures`: a page that cannot be drawn.
- `commits-and-pipelines`: a job log with very long lines.
- `reading-order`: a file with any name.

## Impact

- Shared: `blocks.ts`, and `markdown-tree.ts` for the parser and its limits. The patterns in `pipelines.ts`, `openspec.ts` and `body.ts`. `table.ts`, for each table that is asked with a name from outside.
- Renderer: `render.tsx`, `MarkdownFile.tsx`, `highlight.ts`, `main.tsx`, and `Boundary.tsx`. `Review.tsx`, for the marks of files.
- Main: `reviews.ts`, for the same marks.
- No new dependency, no new token, nothing else stored on this computer.

## Open Questions

None.
