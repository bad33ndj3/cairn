# Proposal

## Why

cairn gets a new look in several steps. This first step changes only the colours and sizes that every screen reads, so the later steps can build on them.

Today `design/tokens.json` has values for `dark`, `light` and `oled`, but the build writes only `dark`. The new design has three themes: Black, Light and Lavender. Black is the default.

## What Changes

- `design/tokens.json` gets the values of the new design for three themes. The theme ids are `oled` (Black), `light` (Light) and `lavender` (Lavender). `dark` is removed.
- Five new colour tokens: `bg-brand` (fill of the header band), `on-brand` (text on the band), `attention` (your turn, high risk, open threads), `on-fill` (white text on avatar, status and risk fills) and `outline` (the edge of a secondary button).
- `on-action` becomes the text on the main action button only. In Black and Lavender it is dark text on a light button.
- All matches of find on the page take `attention`, because `action` and `accent` are one colour in Black and Lavender.
- New size tokens: list row 40 px, file row 48 px, status bar 32 px, file list 360 px. `size-header` goes from 56 to 44 px.
- The build writes the CSS of all three themes. The app opens in `oled`.
- The contrast check in `./check` runs for every theme in `tokens.json` and also checks control outlines and the focus ring at 3:1.

This change is ready when:

- the build writes a CSS block for `oled`, `light` and `lavender`, each with every colour token;
- `./check` passes the contrast check in all three themes;
- the app opens in `oled`, and screenshots of the list, a document and a diff show no broken colours.

Not in this change:

- Choosing a theme, storing the choice, and what to do with an unknown stored id. That is package 11 (settings).
- Any change to layout or screens: the band, the status bar, the new list rows. Those are package 2 and later. The new size tokens exist but no screen uses them yet, except `size-header`.
- Making the diff and diagrams follow a light theme. They are set to dark today (`CodeDiff.tsx`, `diagram.ts`). That matters once Light can be chosen.
- `color-scheme: dark` in `style.css` stays. Light needs `light` there; that comes with the switch in package 11.

## Capabilities

### New Capabilities

- `design-tokens`: the themes, the default theme, and the contrast every theme must reach.

### Modified Capabilities

None.

## Impact

- Every screen changes colour: today's grey `dark` becomes true black (`oled`).
- `size-header` becomes 44 px. No screen reads it yet: today's header grows with its content. The band of package 2 is the first to use it. So no layout moves in this change.
- The `appearance` capability of the change `read-merge-request` still names dark, light and OLED. This change replaces dark with Lavender. Its scenarios on choosing and remembering a theme come with package 11.
- No new dependency. Nothing is stored and nothing talks to GitLab.

## Open Questions

None. The outline question is decided: a colour token `outline`, one solid colour per theme. Black and Lavender take `text-muted` at 70% over `bg`; Light takes 75%, because 70% reaches only 2.98:1 on `bg-hover`.
