# Copy links

## Sub-features

One action to copy something from a review: the link of the merge request, the link of one comment, and the full path of a file in the repository. The same button (`src/renderer/CopyButton.tsx`) copies the source branch, a commit id and the skill in the settings. After copying, the icon turns into a check mark for 1.3 seconds and the status line says what is copied. A pasted comment link opens at that comment, also when it is an answer far down in a thread.

## How to get to it (user POV)

Open the parcel link. "Copy link" stands top right, next to Finish review; in a narrow window it is only the icon. Point at a comment, or go through it with Tab: a copy button shows at the end of the line with the name. Open a file: the copy button stands behind the path. Paste a copied comment link on the start screen to go back to that comment.

## Driving it with Playwright

The buttons are named "Copy link to this merge request", "Copy link to this comment" and "Copy file path". Read the clipboard with `app.evaluate(({ clipboard }) => clipboard.readText())` and the spoken words in `.review > .unseen[role="status"]`. The numbers of the comments are in `fake.state.discussions[…].notes[…].id`. Run `npm run test:app -- tests/copy-links.spec.ts` for all of it, with a narrow window in every theme and the way back from a copied link.

## Gotchas

The class `copied` is on the button as long as the check mark shows. Use `page.clock` to test the time, and `page.emulateMedia({ reducedMotion: 'reduce' })` for the change without movement. The button of a comment is always there with opacity 0, so nothing moves when it shows. Playwright calls it visible; check `opacity`. A pending comment has no button. With more than 40 threads, a card that is not drawn yet has no buttons until it comes near the screen. The tests share the clipboard of the computer with everything else that runs, so poll for the expected text. The list of merge requests has no copy button: a row is one button.
