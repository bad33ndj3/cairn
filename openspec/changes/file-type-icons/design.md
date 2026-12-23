# Design

## Source of the icons

| Option | License | Result |
| --- | --- | --- |
| [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme/tree/v5.41.0) 5.41.0 | MIT | **Chosen.** Filled shapes that stay clear at 16 pixels, a gopher of 2 kB, and icons for TypeScript and JavaScript tests |
| [vscode-icons](https://github.com/vscode-icons/vscode-icons) | MIT | Has a gopher too, but the letters of YAML and TOML are thin, and Markdown is nearly invisible on Black |
| [Catppuccin icons](https://github.com/catppuccin/vscode-icons) | MIT | Calm outlines, but Go is the "GO" letters and most lines are too pale on Light |

`@pierre/diffs`, which cairn has already, brings only icons for a changed, new, moved or deleted file. No type.

The package has over 1,200 icons, so cairn does not depend on it. The 24 files we use are copied without changes to `src/renderer/file-icons/`. `NOTICE.md` in that folder has the source, the version and the full license. The build copies it into the app, because MIT asks for it in every copy. The Go gopher was designed by Renee French and has the [CC BY 4.0 license](https://github.com/golang/go/blob/master/README.md), so `NOTICE.md` and the README name the designer.

## The type comes from the name

`src/shared/file-type.ts` has its own list. `highlight.ts` cannot serve both: it has no images, lock files, tests or Protobuf, and it loads grammars. `go.mod` and `go.sum` get the gopher and not a lock, because they say "Go" first. A Go test also gets the gopher: the set has no icon for it. A `.d.ts` file is TypeScript.

## Colors

The rule is that colors come from `design/tokens.json`. These drawings are pictures, like an avatar, so they keep their own colors: a blue "TS" is recognized by its blue. No color of an icon is used for anything else, and none stands in CSS or in a component. `scripts/design.mjs` is unchanged and still checks every style sheet and component.

A picture is outside that check, so a window test measures the pixels: at least 8% of the square of each icon must reach 3:1 against the row, plain and hovered, in each theme. A current row has the same background as a hovered one. The yellow icons failed in Light and the purple CSS icon in Lavender. One `filter: brightness()` per theme solves both, so there is no second set of files.

## Drawing

The icon is an empty `span` with `aria-hidden` and a CSS background. The build puts each drawing in the CSS as a `data:` address, which the content policy already allows for images. So nothing loads later and no SVG text goes into the page. The size is `size-icon`, 16 pixels, in a column of its own in the row, so names start at the same place.

An `<img>` per row was tried first. With 1,000 files it made opening the tree about twice as slow (median of 15, two separate runs each: 63 and 75 ms without icons, 125 and 153 ms with `<img>`).

Measured on 23 December 2026 with 1,000 files and every folder open, in Light, on a busy Linux machine. The same window switched between the variants, 25 times each, two rounds. The times are the median processor time of the page for opening the tree:

| Variant | Round 1 | Round 2 |
| --- | --- | --- |
| No icon | 91 ms | 81 ms |
| Icon | 94 ms | 83 ms |
| Icon with the filter | 104 ms | 84 ms |

The differences are smaller than the spread between the rounds.

## Risks

- [Logos are trademarks of their owners] → They only show the type of a file. `NOTICE.md` says so.
- [The name loses 24 pixels] → A long name is cut as before, and the full path is in the `title`.
