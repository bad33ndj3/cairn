// The choices on the settings page, and what a stored value means. A stored value can come from an older cairn.

/** The ids of `design/tokens.json`. Black is the default. */
export const themes = [
  { id: 'oled', name: 'Black', note: 'True black, blue accent.' },
  { id: 'light', name: 'Light', note: 'Paper white, blue accent.' },
  { id: 'lavender', name: 'Lavender', note: 'Dark purple, lavender band.' },
] as const
export type Theme = (typeof themes)[number]['id']

/** The sizes of `design/tokens.json`. Normal is the default. */
export const textSizes = [
  { id: 'normal', name: 'Normal' },
  { id: 'large', name: 'Large' },
  { id: 'larger', name: 'Larger' },
] as const
export type TextSize = (typeof textSizes)[number]['id']

/** A theme that cairn knows. Anything else, such as the old `dark`, is Black. */
export const themeOf = (stored: unknown): Theme => themes.find((t) => t.id === stored)?.id ?? 'oled'

/** A text size that cairn knows. Anything else is Normal. */
export const textSizeOf = (stored: unknown): TextSize => textSizes.find((s) => s.id === stored)?.id ?? 'normal'

/** What the local database keeps about projects: the open merge requests per project in the last list, and the projects that are off. */
export type StoredProjects = { open: Record<string, number>; off: string[] }

export type ProjectChoice = { name: string; open: number; on: boolean }

/** A stored value that is broken or from an older cairn counts as nothing stored. */
export function storedProjects(value: unknown): StoredProjects {
  const v = value && typeof value === 'object' ? (value as Partial<StoredProjects>) : {}
  const open = v.open && typeof v.open === 'object' && !Array.isArray(v.open)
    ? Object.fromEntries(Object.entries(v.open).filter(([, n]) => Number.isInteger(n) && n >= 0))
    : {}
  const off = Array.isArray(v.off) ? [...new Set(v.off.filter((p): p is string => typeof p === 'string'))] : []
  return { open, off }
}

/** After a check: the counts of this list. A project that is off stays known, so it can be turned on again. */
export function afterCheck(before: StoredProjects, projects: string[]): StoredProjects {
  const open: Record<string, number> = {}
  for (const p of projects) open[p] = (open[p] ?? 0) + 1
  return { open, off: before.off }
}

/** The projects for the settings page, by name. A project that is off and no longer in the list shows with 0 open. */
export function projectChoices({ open, off }: StoredProjects): ProjectChoice[] {
  const names = new Set([...Object.keys(open), ...off])
  return [...names].sort((a, b) => a.localeCompare(b)).map((name) => ({ name, open: open[name] ?? 0, on: !off.includes(name) }))
}

/** Turns one project on or off. */
export function choose(stored: StoredProjects, name: string, on: boolean): StoredProjects {
  const off = stored.off.filter((p) => p !== name)
  return { open: stored.open, off: on ? off : [...off, name] }
}

/** Merge requests of this project show up in the list. */
export const isOn = ({ off }: StoredProjects, project: string) => !off.includes(project)
