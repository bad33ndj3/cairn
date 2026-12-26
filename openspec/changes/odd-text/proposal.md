# Proposal

## Why

The text of a merge request comes from other people, and it can be odd: with comments that GitLab hides, with a name that is also a word of JavaScript, or simply very long. cairn shows such a text to somebody who has to decide about it. So every word of a change is on the page, and the window keeps working.

## What Changes

- The page of a changed Markdown file shows what GitLab hides, muted and with the words "Hidden in GitLab".

Not in this change:

- The page of a file that the merge request does not change, a description and a comment. What GitLab hides stays hidden there.
- Characters without a shape, such as a space without width.
- Settings inside a diagram, apart from its comments. The code view of the file has its whole source.

It is ready when each scenario below has a test that passes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `markdown-view`: what GitLab hides.

## Impact

- Shared: `blocks.ts`.
- Renderer: `render.tsx`, `MarkdownFile.tsx`, `highlight.ts`.
- No new dependency, no new token, nothing else stored on this computer.

## Open Questions

None.
