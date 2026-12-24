# The look of cairn

Read this before you change something a user can see.
It names only what is in the code today.

## Start here

1. Need a button? Give a `<button>` one class from the table below. Do not shape a new one.
2. Need a size, a colour or a distance? Take a token from [design/tokens.json](design/tokens.json).
3. Run `./check --quick`. It names the line and what to use.
4. Look at your change in Black, Light and Lavender (Settings, Theme), and in a window of 700 px.

## The buttons

They are in [style.css](src/renderer/style.css), under "One family of buttons".

| You need | Class | Never |
| --- | --- | --- |
| the one main action of an area | `btn-primary` | two in one area |
| an action beside it | `btn` | |
| an action in a row or a bar | `btn-small` | a pill, a chip |
| only an icon | `btn-small icon-button`, with an `aria-label` | an icon without a name |
| a word that does something | `btn-link` | an underlined blue link |
| a choice from a few | `seg`, or `choice` around `btn-small` | loose buttons |
| Merge | `btn-merge` | green on another button |

A button is 32 px high, and a word that does something 24. A field beside a button is as high and has the same edge.
The smallest thing to click is 24 by 24 px (`--size-target`).

## What the quick check guards

[scripts/design.mjs](scripts/design.mjs):

- Colours, sizes, distances, corners and shadows come from tokens.
- Contrast in every theme: 4.5 to 1 for text, 3 to 1 for edges.

[scripts/look.mjs](scripts/look.mjs):

- Two weights: `--weight-regular` and `--weight-strong`.
- Icons take their line from `style.css`. No `stroke-width` of your own.
- An underline only on a link or a word inside a sentence.
- A shadow only on what floats above the page.
- A control keeps a sign of focus.
- No dimmed text with `opacity`.
- Nothing shows only under the pointer.

The window tests guard that a tab, a button and the bar above a file keep their place.

## What only you can guard

The check missed 8 of 15 planted mistakes. [The test](src/main/look-rules.test.ts) lists them. These are yours:

1. **Accent means: you can click here, or you are here.** Never a status.
   Green, red and yellow are statuses, always with a word or an icon.
2. **One filled button per area.** A dialog, a card and a bar are each one area.
3. **No new shape for a button.** A second class that changes height, corner or weight is a new shape.
4. **What belongs together starts on the same line.**
5. **Quiet until it matters.** New things start as `btn-small` and muted text.
6. **Empty, loading and error say what the user can do.** They stand where the content will stand.

## What must never get worse

- No information goes away. No action moves. No click is added.
- No row gets higher where the user reads code or files.
  A row in the list of merge requests has two lines of 48 px: there the user looks for a title, and it needs the full width.
- No name for a screen reader and no key changes, unless the task says so.
- Nothing gets slower: no blur, and animate only `opacity` and `transform`.

## When the check is wrong

It can be. Do not switch it off, and do not work around it with another property.
Say in the pull request which line, which rule, and why the rule does not fit.
