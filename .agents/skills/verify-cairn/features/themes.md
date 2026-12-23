# Themes and tokens

## Sub-features

Colours and sizes from `design/tokens.json`: three themes (`oled`, `light`, `lavender`), the default theme, and the contrast check in `./check`.
 Every icon has a stroke of 1.5 px on the screen (`size-icon-stroke`, with `vector-effect`). The `leading-*` tokens round a line of text to whole 4 px. Buttons, fields and choices are one family, set once in `style.css` (`.btn-primary`, `.btn`, `.btn-small`, `.btn-merge`, `input`) and `list.css` (`.seg`, `.choice`): 32 px high, corners of 6 px, only loud buttons bold.
## How to get to it (user POV)

Start cairn. It opens in Black (`oled`): a true black page. Open the parcel link. The Open label and the avatar letters are white on their fills. Secondary buttons have a grey outline.

## Driving it with Playwright

Start with `sample` and `description`. Read `getComputedStyle(document.body).backgroundColor`: it is `rgb(0, 0, 0)`. Read `--size-header` on `:root`: `44px`. Open the link and read the colour of `.status` and the border of `.btn`. Take `picture`s of the list, a document, a diff and the conversation to look for hard-to-read colours.

## Gotchas

Nothing sets `data-theme` yet, so only `oled` shows in the window. To look at `light` or `lavender`, set `document.documentElement.dataset.theme` in a throwaway test; never in a committed test of a user path. No screen reads `size-header` yet. The contrast check runs without a window: `node scripts/design.mjs`.

For “Hardcoded control height”, `node scripts/design.mjs` must reject a literal 36px row height and accept `var(--size-control-large)`. The same check covers width, both minimum dimensions, top and inset, including calculations.
