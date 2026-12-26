# Markdown reading

## Sub-features

Read diagrams, tables, highlighted code and pictures. Follow a link inside a document. Read what GitLab hides in a changed file.

## How to get to it (user POV)

Open the parcel sample. Pick design.md. Also reach Waiting time from the design link in proposal.md.

## Driving it with Playwright

Click `page.locator(".file", { hasText: "design.md" })`. Wait for `getByAltText(/^Diagram/)`, the table value “14 minutes” and the queue picture. The script remains text. Check the window title and empty outside request list. In proposal.md click the link named design. The Waiting time row gets focus.

For hidden text, open a changed file with an HTML comment, as in `tests/odd-text.spec.ts`. Wait for “Hidden in GitLab” in `.doc`.

## Gotchas

The sample picture from another host stays blocked. Only the explicit load button may try it. The test intercepts the request locally and expects a load error.

A description, a comment and a file that is not changed keep an HTML comment hidden. Only a block with nothing but comments counts as hidden.
