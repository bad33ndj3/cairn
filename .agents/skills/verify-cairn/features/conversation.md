# Conversation

## Sub-features

The conversation tab: the description as a page ("Sam opened this …", reading size, at most 76 characters wide), threads and comments on cards, and a side column with the reading order card ("0 of 8 viewed", "Start with 1. …"), warnings about that order, and the Checks card. There is no list of files here: that is only in the Files tab. The Checks card says "Ready to merge" or "Not ready to merge" with one reason, in the order of RULES.md (rule: `verdictOf()` in `src/shared/checks.ts`), and folds. Finish review is a dialog in the middle with Close and "N files not viewed yet". Comments that GitLab refused show as a card in the dialog ("1 of 3 comments was not sent", Try again) and in the conversation ("1 comment was not sent", Open Finish review).

Where the letter of a person stands, their picture from gitlab.com takes its place: at the description, in threads and at pending comments. The Commits tab keeps its letters: GitLab gives no picture there.

## How to get to it (user POV)

Open the parcel link: the conversation opens. Write three comments with "Write a comment" and Ctrl+Enter, then Finish review and Comment. When GitLab refuses one, it stays pending and a card says so; Try again sends only that one.

## Driving it with Playwright

Use `getByTestId('conversation')`. The Checks card is `.checks-card`; its `summary` holds the head and the one reason, `.check` the lines. Set the merge facts on the fake: `Object.assign(s.mr, { detailed_merge_status: 'need_rebase', has_conflicts: false, draft: true, head_pipeline: { status: 'running' } })` and `s.approvals = { ...s.approvals, required: 2, by: [kim] }`, then press Refresh in the status bar. Refuse a comment with `s.refuse = 'Two'`. The not-sent card is `.state-card`; the dialog is `getByRole('dialog', { name: 'Finish review' })`.

## Gotchas

Without `detailed_merge_status` the fake says nothing, so the card says "Checking if it can be merged". Its line for the branch then says "Conflicts not known", and without an answer about approvals the line says "Approvals not known" (rule: `checksOf()`). The watch sees changes to mergeability and conflicts even without a new timestamp. Run `npx vitest run src/main/look.test.ts`. The card is not there for a merged or closed merge request. See [Merge](merge.md) for the actions below the card.

For “Checks after a push”, switch the fake from failed to passing and refresh. Check the verdict and pipeline before showing the newer files.

For “Thread with a diff” run `tests/conversation.spec.ts`. Check the two centred columns, the reading order card in the right column, no file list, the old and new lines in the thread and the reply draft. Only an explicit send may write.

For “Pictures of people”, give a person an `avatar_url` as `https://gitlab.com/uploads/-/system/user/avatar/2/sam.png`, and put the picture in `oauth.faces` under its path (`facePng` in `tests/faces.ts` draws one). `oauth.faceLog` holds every request for a picture, and `oauth.holdFaces` keeps them waiting. The rules are in `src/main/faces.test.ts`.
