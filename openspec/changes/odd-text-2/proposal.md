# Proposal

## Why

Somebody who reads a change trusts what cairn says about it. In a few places cairn said something that it did not know, or left something out without a word. This change goes on from `odd-text`.

## What Changes

- The Checks card says "Approvals not known" and "Conflicts not known" as long as GitLab did not say it.
- A line of the reading order that is not a step shows with its own words, below the skipped steps. A second reading order stays in the description.
- "Load it from" a website asks only that website. When the picture is at another one now, cairn asks again with its name.
- "Show old text" says which words GitLab hides, as the page does. The find bar also finds an address in a removed block.
- A large diff in a code block has its layout again.
- When the stored file does not open, cairn says so and where it is. The user chooses what to do. cairn never removes the file.
- A card above a file names the changed lines with characters that a reader cannot see, or that change the order of the text.

It is ready when each scenario below has a test that passes.

## Capabilities

### New Capabilities

- `hidden-characters`: which lines of a file have them.

### Modified Capabilities

- `conversation`: what the Checks card says when it does not know.
- `reading-order`: lines that are not used.
- `start-and-connection`: a stored file that does not open.
- `markdown-view`: a picture that is at another website, hidden text in old and removed text, and a large code block.

## Impact

- Main: `reviews.ts` and `faces.ts`, for a picture from a website. `store.ts` and `main.ts`, for a stored file that does not open.
- Shared: a new rule `unseen.ts`, `checks.ts`, `blocks.ts`, `markdown-tree.ts` and `reading-order.ts`, and with that the script of the `reading-order` skill.
- Renderer: a new card `UnseenCard.tsx`, `ReadingOrder.tsx`, `render.tsx`, `CodeFile.tsx` and `MarkdownFile.tsx`.
- No new dependency, no new token.

## Open Questions

None.
