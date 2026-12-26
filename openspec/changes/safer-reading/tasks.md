# Tasks

Names between quotes are scenarios in `specs/`. Tests use the fake GitLab with invented data.

## 1. The mode of a file

- [x] 1.1 A new file keeps its mode, and there are words for it. Verify "New link", "New program" and "Changed mode" in `src/shared/files.test.ts`.
- [x] 1.2 A link or a program is not in a group with normal files. Verify "New link or program" in `src/shared/same-edit.test.ts`.
- [x] 1.3 Files that the user viewed with an older cairn stay viewed. Verify "Viewed files of an older cairn" in `src/main/reviews.test.ts`, with what the real older code stored.
- [x] 1.4 The label stands above code and Markdown. Verify "New link, New program, Changed mode" in `tests/safer-reading.spec.ts`.

## 2. Large files

- [x] 2.1 cairn stops reading a picture or a text at its limit, and one of exactly that size still works. Verify "Large file in the repository" in `src/main/reviews.test.ts`, which counts the bytes.

- [x] 2.2 A limit for files that the merge request changes, and for the current spec. Above it, the change, the comments and the own text stay on the page. Verify "Changed text", "Current spec" and "Binary file" in `src/main/reviews.test.ts`, "Changed text of 3 MB" and "Hidden characters above the limit" in `tests/safer-reading.spec.ts`, and "too large to compare" in `src/main/since.test.ts`.

## 3. The certificate of GitLab

- [x] 3.1 The variable is gone before the first request. Verify "Certificates" in `tests/safer-reading.spec.ts`, which starts cairn as `npm start` does.

## 4. The install guide

- [x] 4.1 The guide uses a new folder. Verify "Download the script" in `src/main/release-feed.test.ts`.
