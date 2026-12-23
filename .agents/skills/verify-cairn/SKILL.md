---
name: verify-cairn
description: Drive cairn's real Electron desktop window with Playwright and a fake GitLab. Use to check a review, reproduce a UI bug or collect screenshots.
---

## Launch

From the worktree root on macOS or Linux, run `./setup` once while online. Linux needs no screen or Xvfb. Then run:

```sh
npm run test:app -- tests/offline.spec.ts -g 'design.md line'
```

This builds local edits, starts hidden Electron with empty user data, and seeds
the nine-file parcel review. The fake GitLab lives in a temporary directory.
The app creates SQLite on first launch. No account, external server or browser is needed.
The window is ready when the link box is editable. The test opens the conversation,
marks two files, reads below a diagram and restarts offline. It closes both processes.
One pass means the file, sentence height and marks survived.

## Doctor

[doctor](../../../tests/app.ts) runs automatically before driving each new window.
It only reads the source fingerprint, process, app root, hidden window, profile,
fake and link input. For a fresh diagnosis rerun the Launch command.
On a mismatch stop that run and rebuild with the same command. Never attach to a
running desktop session. Separate worktrees can run together.

## Drive

Pick a row in the [feature map](features/README.md). Run its full command, then
cover each other entry point listed for the behavior you changed. Use the same
[Playwright harness](../../../tests/app.ts) in new tests. For example, inside a
test with `page` from `start` and `link` from [the fake](../../../tests/fake-gitlab.ts):

```ts
await page.getByLabel('Link to a merge request').fill(link)
await picture(page, 'link')
await page.getByRole('button', { name: 'Open', exact: true }).click()
await expect(page.getByTestId('conversation')).toBeVisible()
await picture(page, 'conversation')
```

Use names, roles and review line numbers. Drive the real controls and keys.
Only simulate external boundaries. Never set renderer state or call app internals to skip a step.
If a seed is missing, fail the journey and record the reason under Gotchas.

## Evidence

Playwright prints `.verify/evidence/<run>/`. Keep `report.jsonl` and the PNGs.
Capture the action and its result with `picture`, especially before closing a dialog.
Check the fake's `log()`, `writes()` and `state` or reopen the saved profile.
For a read, prove the expected requests arrived and no writes or external calls occurred.
For login, use only the local server and intercepted browser of [login tests](../../../tests/login.spec.ts).
Never put login material in screenshots or output. Inspect the images. Report the scenario,
expected and observed effects, proof path and what remains untested. Fakes cannot prove real login.

## Cleanup

Let the test finish or interrupt once with Ctrl+C. The shared fixture closes its own
apps and [teardown](../../../tests/temporary.ts) removes only that run's temporary parent.
Login tests close their own loopback server. Do not kill processes by name.
Confirm the report and screenshots still exist in the printed directory after exit.

## Helpers

No separate launcher. The command above uses [the restart test](../../../tests/offline.spec.ts).
Run `npm run test:app -- tests/offline.spec.ts` for all nine stops.
For simultaneous runs set `CAIRN_MARK=proposal.md` before the Launch command in one
worktree and `CAIRN_MARK=tasks.md` in the other. Each must show just that file as viewed.
Use `/maintain-verification-skill` to keep the map current.
