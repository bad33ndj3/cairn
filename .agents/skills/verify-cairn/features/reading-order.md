# Reading order and interrupted review

## Sub-features

See the author’s steps and reasons, mark a file, and resume offline.

## How to get to it (user POV)

Use Start with 1. delivery/spec.md in the conversation, or click Files and choose a file from the list. Click Viewed, next or press v. In the file that opens, Space reads on at once. Reopen the recent review after restart.

## Driving it with Playwright

Use `block()` in [order tests](../../../../tests/reading-order.spec.ts). Check the Reading order region, first file, level and note. Run `npm run test:app -- tests/offline.spec.ts` for Interrupted review. The [nine stops](../../../../tests/offline.spec.ts) mark proposal.md and tasks.md. Click the named text and compare its height after reopening with the fake offline. Expect the same current file, less than two pixels of drift, exactly the marked names and zero writes.

## Gotchas

The words of the block are not in the description. A line that is no step is in “N steps of the reading order were skipped”, with its words: run “Line that is not used” in the order tests. After a change in `src/shared/reading-order.ts`, run `npm run build` too: it makes the script of the skill again.

The ordinary eight-file sample includes an image. The restart sample keeps it as an asset and uses nine readable changes. Stop below the diagram and on the wrapped line too. The offline alert takes space, so short pages can have no room to scroll. At 1200 pixels or less the file list starts hidden: click “Files, 0 of 8 viewed” above the file first, or start at 1440 with `CAIRN_WIDTH`.
