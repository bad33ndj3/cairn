# Markdown reading

## Sub-features

Read diagrams, tables, highlighted code and pictures. Follow a link inside a document. Read what GitLab hides in a changed file. Open a folded part of a description or a comment.

## How to get to it (user POV)

Open the parcel sample. Pick design.md. Also reach Waiting time from the design link in proposal.md.

## Driving it with Playwright

Click `page.locator(".file", { hasText: "design.md" })`. Wait for `getByAltText(/^Diagram/)`, the table value “14 minutes” and the queue picture. The script remains text. Check the window title and empty outside request list. In proposal.md click the link named design. The Waiting time row gets focus.

For hidden text, open a changed file with an HTML comment, as in `tests/odd-text.spec.ts`. Wait for `.doc .hidden-text`. The words “Hidden in GitLab” come from the style, so a text locator does not find them. A picture that is not loaded has its address there too. For another address, click “Show old text” in the same test file. Hidden words have the label there too: wait for `.row.changed .hidden-text`.

For hidden characters, wait for `getByRole('status', { name: 'Hidden characters' })` above a code file or a Markdown file. Write them as `\u200b` in a test, so a reader of the test sees them.

For a part that is too much to lay out, wait for `getByRole('region', { name: 'Text as it was written' })`. `oddMarkdown` in `tests/rule-load.ts` has such texts.

For HTML in a comment, use `botComment` in `tests/rule-load.ts`. Click `.thread .text summary`, or press Enter on it. `hostileHtml` there has what must never run: `window.ran` stays undefined.

## Gotchas

The sample picture from another host stays blocked. Only the explicit load button may try it. The test intercepts the request locally and expects a load error. A website can say that the picture is at another one. Then the button names that one, and nothing is asked there before a click: “Picture that is at another website” in `tests/odd-text.spec.ts`.

A description, a comment and a file that is not changed keep an HTML comment hidden. Only a block with nothing but comments counts as hidden.

HTML is laid out only in a description and a comment. In a file, also one that is not changed, every tag is text. A complete script in a comment is not on the page at all, unless the text has a sign that only GitLab reads, such as `$` or `[[`. Behind HTML that cairn is not sure of, such as a `style` or a tag that never closes, a script and an HTML comment are text.
