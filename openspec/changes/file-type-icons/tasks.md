# Tasks

Names between quotes are scenarios in `specs/`.

## 1. The riskiest part: icons that are clear and free to use

- [x] 1.1 Compare three icon sets at 16 pixels on the backgrounds of the three themes. Copy the chosen icons, with source, version and license in `NOTICE.md`, and put that file in the build. Verify that `dist/renderer/file-icons-NOTICE.md` exists.
- [x] 1.2 Verify "Readable icons" with a window test that measures the pixels in each theme.

## 2. The type and the row

- [x] 2.1 Find the type from the name in `src/shared/file-type.ts`. Verify "Full name before extension", "Test files" and "Unknown type" with `src/shared/file-type.test.ts`.
- [x] 2.2 Show the icon in the tree. Verify "Icons for known types", "Screen reader" and "Names stay aligned" with `tests/file-type-icons.spec.ts`, and "No connection" by checking that each drawing is a `data:` address in the CSS.
- [x] 2.3 Measure opening a tree of 1,000 files with and without icons. Write the numbers in `design.md`.

## 3. Check in the running app

- [x] 3.1 Add the icons to the feature map. Take screenshots of the tree with every type in the three themes and look at them.
