# Design

## Decisions

### 1. HTML becomes a part of the tree, and never HTML again

The Markdown parser gives a tag as a piece of text. `html.ts` finds the pairs and makes a part of the tree of each: `element`, `link` or `image`. `render.tsx` makes a React element of each part. So no HTML of the text reaches the window, and `innerHTML` is nowhere. The name of the element and its attributes come from the lists in `html.ts`, not from the text.

A link is the link that Markdown has, so it opens only `http`, `https` or a file. A picture is the picture that Markdown has, so a website is asked only after a click. The Content-Security-Policy in `src/main/main.ts` is a second lock for scripts, pictures and frames. It allows styles inside the page, because cairn uses them. So for `style`, the list is the only lock.

A library that cleans HTML was the other way. It is a new dependency, and gives HTML back.

### 2. The list

GitLab uses [the list of `html-pipeline`](https://github.com/gjtorikian/html-pipeline/blob/v2.14.3/lib/html/pipeline/sanitization_filter.rb) with a few [changes of its own](https://docs.gitlab.com/user/markdown/#inline-html). cairn takes what bots use, such as [Danger](https://github.com/danger/danger/blob/master/lib/danger/comment_generators/gitlab.md.erb) and [Renovate](https://github.com/renovatebot/renovate/blob/main/lib/workers/repository/update/pr/changelog/hbs-template.ts), and what costs nothing more:

- To fold: `details` with `open`, `summary`.
- In a sentence: `b` `strong` `i` `em` `s` `strike` `del` `ins` `sub` `sup` `kbd` `code` `tt` `br`.
- Blocks: `p` `div` `blockquote` `pre` `hr` `h1` to `h6`.
- Lists: `ul`, `ol` with `start`, `li`, `dl` `dt` `dd`.
- Tables: `table` `thead` `tbody` `tfoot` `tr`, and `th` `td` with `colspan` and `rowspan`.
- `a` with `href` and `title`, `img` with `src`, `alt` and `title`.

Attributes that only change the look do nothing, and the tag still works: `align`, `valign`, `width`, `height`, `border`, `cellpadding`, `cellspacing`, `target`, `rel` and `data-…`. Danger writes them on every table. With any other attribute, such as `style`, `class`, `id` or `on…`, the tag stays text. GitLab drops such an attribute without a word. cairn shows it, because a reviewer may want to know.

These stay text, also where GitLab lays them out: `span`, `small`, `mark`, `q`, `cite`, `abbr`, `samp`, `var`, `dfn`, `time`, `figure`, `figcaption`, `caption`, `col`, `ruby`, `wbr`. Names of signs other than `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&apos;` and `&nbsp;` stay as they are between the tags of a block. In Markdown the parser knows them all.

### 3. Tags without a partner

A tag without its partner stays text. Only `details` goes on, to the end of what it stands in, as in GitLab. A bot can write a broken end tag, and that tag is then text in the block. A part of a table or a list outside one stays text too.

### 4. A complete script shows nothing

Such code never ran. Now it is not on the page either, and the find bar and a copy do not have it. This is the one place where words of the author go away without a sign, by choice of the owner. GitLab does the same. In a block of code and between backticks it shows as always.

**Words of a script that GitLab shows never go away.** A stranger could else hide a note from the reviewer. So a script goes away only in a shape that cairn is certain of, and is text in every other one:

- It starts with `<script`, its attributes and `>`, and goes on to its own `</script>`, with no other script in it.
- It starts and ends in the same part of the text: on lines of its own, in a sentence, or in a `details`.
- The text has nothing that only GitLab reads, such as `$`, `[[`, an alert (`[!note]`), a footnote (`[^1]`), front matter or a line that starts with `:`. That also counts for a `$` in the script.
- All HTML before it is a complete tag or a complete comment, and no tag such as `title` or `svg`, in which a browser reads in another way.

Text never runs, so a script that shows is safe.

An HTML comment on lines of its own stays hidden beside a `$` and so on, because bots put their marks there. A comment in a sentence with such a sign is text, and so is every comment behind HTML that cairn is not certain of. So cairn can show more than GitLab, such as a hidden mark of a bot.

**Known limit:** cairn hides an HTML comment in two places where GitLab can show it, as it did before this change. One is a footnote, when a `style` or a tag like it stands further on: GitLab moves the footnote behind that tag. The other is front matter that ends with another sign than it starts with, such as `---` and then `...`.

**`style` is text**, like every tag that is not on the list. GitLab takes away the tag and shows the words in it, so hiding them would hide words that others see.

### 5. A file stays text

On the page of a changed file the reviewer approves the source, so every tag is there. That stays.

A Markdown file that is not changed stays the same as a changed one. The page of a file is made of blocks, with a line number and a place for a comment each. A `details` around ten blocks does not fit in one. And the same file would look different before and after a change. GitLab does lay it out there. HTML comments stay hidden in such a file, as before.

### 6. Limits

- Time: each sign is read once, also in a tag that never closes. The time grows with the length of the text. `tests/speed.spec.ts` holds it.
- Depth: tags count for the same limit of 100 levels as quotes and lists. Deeper, the part shows as it was written.

### 7. Folding and the rest of the page

`details` is the one of the browser. So the keyboard and a screen reader know it, and it stays open when news from GitLab draws the page again. After the user leaves the conversation and comes back, it is folded again.

The words of a folded part are on the page. So the find bar counts them, and opens the part when it goes there. A thread that is not drawn yet gives the same words from its tree. Its place has a fixed height until it is drawn, so folding changes nothing there.
