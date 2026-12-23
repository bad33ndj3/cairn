# Tasks

Names between quotes are requirements or scenarios in `specs/`. A task is ticked only when everything in its verify line passes.

## 1. The riskiest part: the contrast check

- [x] 1.1 Run the contrast check for every theme in `tokens.json`, with the new pairs, control outlines and the focus ring. Verify "Readable in every theme" by breaking one value on purpose and reading the failure.

## 2. Tokens

- [x] 2.1 Put the values of the three themes, the five new colour tokens and the new sizes in `design/tokens.json`. Remove `dark`. Verify "The old theme is gone" and that `./check --quick` passes.
- [x] 2.2 Use `on-fill` where screens put text on avatar, status and risk fills, and `outline` on the edge of `.btn`. Give all matches of find on the page `attention`, because `action` and `accent` are one colour in Black. Verify "Text on a filled surface" and the find test "Highlight".

## 3. Build

- [x] 3.1 Write one CSS block per theme. Verify "CSS for each theme" and "A value is missing".
- [x] 3.2 Add a window test that the app opens in `oled` with a 44 px header size. Verify "Open the app", "Nothing chosen" and "Header", and add the row to the feature map.

## 4. Check in the running app

- [x] 4.1 Take screenshots of the list, a document, a diff and the conversation with `verify-cairn`. Verify that no text or control is hard to read and that the header buttons fit.
