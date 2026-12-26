# Proposal

## Why

Bots write their comments with a little HTML: a part that folds, small text, a table. cairn showed every tag as plain text. GitLab lays it out, so a reader has to go there to read the comment.

## What Changes

- A description and a comment lay out the HTML of a fixed list of harmless tags. Markdown between the tags still works.
- A part that folds opens with the mouse, the keyboard, or because the find bar goes to a word in it.
- Every other tag stays text, as before. So does a tag with an attribute that is not on the list, and a tag without its partner.
- A complete script shows nothing, like an HTML comment. Before, its code was on the page as text. It goes away only in a shape that cairn is certain of, and else stays text.
- Text in a file keeps every tag as text.

It is ready when each scenario below has a test that passes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `markdown-view`: HTML in a description and a comment, and in a file.

## Impact

- Shared: a new rule `html.ts`, called by `parseTree` in `blocks.ts`. `markdown-tree.ts` gives its limit for depth to it.
- Renderer: `render.tsx`, `page-search.ts`, `Threads.tsx` and `style.css`.
- No new dependency, no new token, no change of the Content-Security-Policy.

## Open Questions

None.
