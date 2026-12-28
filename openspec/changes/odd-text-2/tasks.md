# Tasks

Names between quotes are scenarios in `specs/`. Tests use the fake GitLab with invented data.

## 1. The Checks card

- [x] 1.1 The lines for approvals and the branch have a state for "not known". Verify "What GitLab did not say" in `src/shared/checks.test.ts`.

## 2. The reading order

- [x] 2.1 Every line is a step, a used heading, or a skipped step with its words. Verify "Line that is not used" in `src/shared/reading-order.test.ts` and `tests/reading-order.spec.ts`.
- [x] 2.2 Only the block that is used leaves the description. Verify "the block is left out of the description, and nothing else" in `src/shared/reading-order.test.ts`.

## 3. A picture from a website

- [x] 3.1 cairn asks no other website than the one on the button. Verify "Picture that is at another website" in `src/main/reviews.test.ts`.
- [x] 3.2 The button gets the name of the other website. Verify the same scenario in `tests/odd-text.spec.ts`.

## 4. Hidden text and code blocks

- [x] 4.1 "Show old text" has the label before hidden text. Verify "Old and new words with hidden text" in `tests/odd-text.spec.ts`.
- [x] 4.2 The find bar finds the address in a folded removed block. Verify "Address in a removed block" in the same test, and in `src/shared/blocks.test.ts`.
- [x] 4.3 Lines in a code block do not count for the limits. Verify "Large diff in a code block" in `src/shared/blocks.test.ts`.
- [x] 4.4 Every kind of link without words shows its address on the page. Verify "the address of a link without words is on the page itself" in `src/renderer/render.test.ts`.

## 5. A stored file that does not open

- [x] 5.1 Opening and closing a damaged file changes nothing that is in it, and it can go to a folder of its own. Verify "Damaged database" in `src/main/store.test.ts`.
- [x] 5.2 The dialog says what happened and where the file is. Verify "Damaged database" in `tests/states.spec.ts`.

- [x] 5.3 The last texts stay when only their file is left, or when its start is damaged. Verify "Only the last changes are left" in the same two files.

## 6. Hidden characters

- [x] 6.1 A rule finds the changed lines, and says nothing about normal text. Verify `src/shared/unseen.test.ts`.
- [x] 6.2 Sentences in the languages that use these characters give no card. Verify "nothing to say about a sentence in" in the same file.
- [x] 6.3 A card above code and Markdown goes to those lines. Verify "Hidden characters" in `tests/odd-text.spec.ts`.
