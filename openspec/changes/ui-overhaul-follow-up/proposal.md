# Proposal

## Why

The UI overhaul of the build design (draft PR #30, branch `overhaul/build-design`) stopped on 2026-12-20 when usage ran out. Packages 1 to 5, 8, 10 and 11 and `states-follow-up` are built. This change holds what is left, so the next session starts from one list.

## What Changes

- Build the packages that are not done: 9 `merge` (parked on branch `build/merge`), 6 `file-list-steps` and 7 `reading-restyle`. Each keeps its own change, as BUILD.md section 4 asks; this change only tracks them.
- Fix the 12 differences from design review round 1.
- Run design review round 2 in all three themes, one full `./check` on macOS, and bring STYLE.md in line with the tokens.

Every task says whether it is **safe** (looks or text only, nothing else depends on it) or **careful** (behaviour, a GitLab call or a shared component). A safe task may be merged on its own once `./check` passes.

This change is ready when every task is ticked, round 2 finds no must-fix, and `./check` passes on macOS.

Not in this change:

- Package 12, the pipeline error on a diff line. The owner dropped it.
- What the design does not draw (BUILD.md section 6): first run steps 2 to 4, the review at 900 px, the file tree view.
- More list columns. The owner decided on 2026-12-20 to keep one Status column for now.

## Capabilities

### New Capabilities

- `design-fidelity`: the finished screens match the build design in all three themes, and the list shows progress and risk. The packages add their own capabilities.

### Modified Capabilities

None here. Each task names the change that owns it.

## Impact

- Only screens and tests; no new dependency. Package 9 is the first part of the overhaul that writes to GitLab.

## Open Questions

- Should package 9 wait until round 2 is done? Advice: yes. It is the only part that writes to GitLab, so it should land on a stable screen.
