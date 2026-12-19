# Comments

## Sub-features

Start a thread from the margin or keyboard, reply and resolve.

## How to get to it (user POV)

Pick delivery/spec.md. Hover over the limit and click Comment on this block. Alternatively click Requirement: Label and press c. Type and choose Send now.

## Driving it with Playwright

Use `row(page, "at most 8 times")` and `field(page)` in [the page tests](../../../../tests/app.spec.ts). Verify each thread and the line numbers in `fake.state.discussions`. For replies run `npm run test:app -- tests/app.spec.ts -g "answer, resolve and reopen"`. Check the thread after each button.

## Gotchas

The unchanged line needs both old and new numbers. A pending comment stays private. Send now publishes only the current comment.
