# Comments

## Sub-features

Start a thread from the margin or keyboard, reply and resolve. Comment on one part of a diagram.

## How to get to it (user POV)

Pick delivery/spec.md. Hover over the limit and click Comment on this block. Alternatively click Requirement: Label and press c. Type and choose Send now.

For a part of a diagram, pick a Markdown file with a flowchart or a sequence diagram. Click a box, a name or the words on a line. With the keyboard: Tab to the diagram, arrow keys to the part, Enter.

## Driving it with Playwright

Use `row(page, "at most 8 times")` and `field(page)` in [the page tests](../../../../tests/app.spec.ts). Verify each thread and the line numbers in `fake.state.discussions`. For replies run `npm run test:app -- tests/app.spec.ts -g "answer, resolve and reopen"`. Check the thread after each button.

A part is `page.getByRole("button", { name: "Comment on The shop" })`, see [the diagram tests](../../../../tests/diagram-parts.spec.ts). The quote stands in `.composer .quote`, and the body in the fake starts with `> The shop`.

## Gotchas

The unchanged line needs both old and new numbers. A pending comment stays private. Send now publishes only the current comment. After a lost answer (`act: 'drop'` in the faults of the fake), a text is only done when it arrived in its own thread or at the place where it was sent. More lines with Shift do not change that place.

`fake.retarget` gives the same head another base, and leaves the threads at their old base. Open the newer version with "Show the newer version". A comment on a removed line then stands at the new number of that line (`.code-notes[data-at="old:7"]`), or above the file as "Outdated thread". Check the excerpt in the conversation too, and the quote in `fake.state.discussions` for a file with `too_large: true`.

A part in the middle of a group lies over the group, so click the group at its name. A pie chart, a Gantt chart and a diagram in a comment have no parts. The parts arrive with the image, so wait for `getByAltText(/^Diagram/)` first.
