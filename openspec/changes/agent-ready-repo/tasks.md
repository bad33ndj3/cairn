## 1. Independent reviews

- [x] 1.1 Give each run its own data and fake services. Verify two sign-ins can wait at once and the nine offline restarts recover the file, line, height and exact marks.
- [ ] 1.2 Run setup twice in two fresh worktrees. Run the checks together. Verify each restarted window shows only its own mark and keeps screenshots after teardown.
- [ ] 1.3 Exercise both agents separately. Verify each discovers the same skill and follows its launch steps.

## 2. Guidance and checks

- [x] 2.1 Link the guide, skill, scenarios, code and tests. Verify quick checks discover every mapped test without a window.
- [ ] 2.2 Verify a broken link, low contrast, invalid skip and stale build each fail. Break a saved position and verify the failure names the file and line.
- [ ] 2.3 Run the skill from a clean profile. Verify the doctor, link, offline result and retained report and images.
- [ ] 2.4 Verify all window sizes and keyboard focus in all three themes when light and OLED ship.
- [ ] 2.5 Verify a real glab client with a unique invented token against a loopback service, including redirects. The current fake replaces glab itself.

## 3. Pull requests

- [ ] 3.1 On GitHub verify a draft runs quick checks, a second push cancels the old run, and the same commit can request a full run.
- [ ] 3.2 On GitHub verify ready-for-review and subsequent commits run the full macOS check for that revision, including hidden windows and offline restarts.
- [ ] 3.3 On GitHub force a desktop failure. Verify the report, screenshots and repeat command survive, then restore the test and verify a passing run.
