# Prototype

This is a test of two promises of cairn: you return to the same sentence, and you can read a diff with the keyboard. The code may be thrown away. The results are in [`design.md`](../openspec/changes/read-merge-request/design.md#prototype-results).

It shows three invented files. It does not talk to GitLab.

## Start

You need Node.js. It was tried with version 22.

```bash
npm ci
npm start
```

The first start downloads Electron. After that, it works without internet.

Open a file with the buttons at the top. Scroll, quit the app and start it again: the same text stands at the same height. **Back** goes to the file you came from. **Layout** switches between inline and side by side.

In a diff: Tab enters it, the up and down arrows move by line, left and right switch sides, and Shift+Tab leaves it.

## Test

```bash
npm test          # 16 tests in the real app, about 2 minutes
npm run types     # check the types
npm run measure   # start time, memory and scrolling, about 5 minutes
```

The tests use a hidden window and their own temporary folder. The measurement shows a window, because a hidden one does not draw at full speed.

## Settings

| Variable | What it does |
| --- | --- |
| `CAIRN_USER_DATA` | Folder for the saved place. Without it, the normal app folder is used. |
| `CAIRN_WINDOW` | `hidden` or `inactive` (visible, but does not take the focus) |
| `CAIRN_DIAGRAM_DELAY` | Makes the diagram load late, in milliseconds. Normal is 800. |
