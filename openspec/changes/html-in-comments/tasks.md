# Tasks

Names between quotes are scenarios in `specs/`. Tests use the fake GitLab with invented data.

## 1. The rule

- [x] 1.1 Tags of the list become parts of the tree, and the rest stays text. Verify `src/shared/html.test.ts`.
- [x] 1.2 A complete script shows nothing, and no words go away that GitLab shows. Verify "shows nothing" and "no words go away" in the same file.
- [x] 1.3 Hostile text keeps the limit for depth, and its time grows with its length. Verify "hostile" in the same file and "the rules" in `tests/speed.spec.ts`.

## 2. The page

- [x] 2.1 Only elements and attributes of the list are made. Verify "HTML in a description or a comment" in `src/renderer/render.test.ts`.
- [x] 2.2 Verify "Comment of a review bot", "Table of a bot", "Blocks in small text" and "Hostile HTML" in `tests/html-in-comments.spec.ts`.
- [x] 2.3 The find bar opens a folded part. Verify "Words in a folded part" in the same file.
- [x] 2.4 A file keeps its tags. Verify "HTML in a file" in the same file.
