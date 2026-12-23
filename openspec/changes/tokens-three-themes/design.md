# Design

## Context

- `scripts/build.mjs` writes `src/renderer/tokens.css` from `design/tokens.json`. It takes only the `dark` value of each colour.
- `scripts/design.mjs` runs in `./check`. It checks that screens use tokens, and checks contrast for `dark`, `light` and `oled`.
- No code switches themes or stores a theme.

## Decisions

### 1. Theme ids

`oled` gets the Black values, `light` the Light values, and `lavender` is new. `dark` goes. Values come from STYLE.md of the design.

### 2. Lavender for tokens the design did not touch

Syntax colours, word-level diff, avatars, logo, `risk-high`, `status-open`, `status-merged` and `file-test` take their `oled` value in Lavender. One exception: `code-control` is lighter in Lavender (about `#cc92c8`), because the `oled` value reaches only 4.43:1 on Lavender's `diff-added-bg`.

### 3. `outline`

Secondary buttons drew their edge in `text-muted`. The design asks for `text-muted` at 70%, and for 3:1 against the surface. In Light, 70% over `bg` reaches only 2.98:1 on `bg-hover`. So `outline` is one solid colour per theme, and the check tests that colour:

- `oled`: `#76767d`, `text-muted` at 70% over `bg`. 4.66 on `bg`, 4.28 on `bg-bar`, 3.70 on `bg-hover`.
- `light`: `#80878e`, 75% over `bg`. 3.51, 3.64 and 3.13.
- `lavender`: `#948fa1`, 70% over `bg`. 5.39, 4.94 and 4.15.

Only `.btn` uses it now: a pure colour swap. Fields, labels and keys keep `text-muted`.

### 4. `on-fill`

`on-action` is dark in Black and Lavender, so it cannot sit on the dark avatar and status fills. `on-fill` is white in all three themes and takes that job.

### 5. Matches of find on the page

All matches had `action`, the current match `accent`. In Black and Lavender those two are the same colour, so the current match no longer stood out. All matches now take `attention` with `bg` text; the current match keeps `accent` with `bg` text. The check already covers both pairs, since `attention` and `accent` reach 4.5:1 on `bg`. The window test "Highlight" proves they differ.

### 6. CSS per theme

The build writes `:root` with the `oled` values and sizes, then one `[data-theme="<id>"]` block per theme with its colours. The app sets nothing, so it shows `oled`. Package 11 only has to set `data-theme` on the root element.

### 7. One contrast check

The check stays in `scripts/design.mjs`, so `./check` keeps one place for token rules. It loops over the themes in `tokens.json` instead of a fixed list. A value for a theme that is not listed fails too, so a removed theme cannot linger.

### 8. `size-header`

No screen reads `size-header` today. The header of a review grows with its title, branch line and tabs. So 44 px changes nothing on screen now. The band of package 2 is the first to use it. The window test checks the token value, not a header height.

## Risks

- The whole app turns from grey to black at once. Screenshots of the main screens in the running app catch broken colours before handoff.
- The shadow tokens use `var(--accent)` and sit in `:root`. They resolve on the element that sets the theme, so package 11 must set `data-theme` on `<html>`, not deeper.
