/** A place where a word can start: the start of a name, a word or a part of a path. */
const starts = (name: string, word: string) => {
  for (let at = name.indexOf(word); at >= 0; at = name.indexOf(word, at + 1)) if (at === 0 || /[\s/._\-!:]/.test(name[at - 1])) return true
  return false
}

/**
 * The items whose name has every word, without a difference between upper and lower case.
 * A word at the start of a name or a part of it comes first, then a shorter name. Otherwise the order stays.
 * `behindOf`: text behind the name, such as a project. Its words count too, below the ones in the name itself.
 */
export function rank<T>(items: readonly T[], words: string, nameOf: (item: T) => string, behindOf?: (item: T) => string): T[] {
  const wanted = words.toLowerCase().split(/\s+/).filter(Boolean)
  if (!wanted.length) return [...items]
  const found: { item: T; at: number; own: number; starts: number; length: number }[] = []
  items.forEach((item, at) => {
    const own = nameOf(item).toLowerCase()
    const name = behindOf ? `${own} ${behindOf(item).toLowerCase()}` : own
    if (wanted.every((w) => name.includes(w))) found.push({ item, at, own: wanted.filter((w) => own.includes(w)).length, starts: wanted.filter((w) => starts(name, w)).length, length: name.length })
  })
  return found.sort((a, b) => b.own - a.own || b.starts - a.starts || a.length - b.length || a.at - b.at).map((f) => f.item)
}
