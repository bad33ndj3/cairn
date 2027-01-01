// What Search anything offers of cairn itself. Each choice does what its button in Settings or in a review does.
// Not here: signing out, removing an account, and anything that sends to GitLab.
import { inPlay } from '../shared/account'
import { textSizes, textSizeOf, themes } from '../shared/settings'
import { accountsNow, choose } from './account'
import type { Extra } from './actions'
import { tabsOn } from './tabs'
import { canChooseLayout, chooseLayout, chooseStored, chooseTextSize, chooseTheme, currentTheme, stored, wideWindow } from './look'

/** The parts of the settings page by their titles, with words that a user would type. */
const parts = [
  ['Theme', 'dark light colour'],
  ['Text size', 'font zoom'],
  ['Open files in', 'file tree'],
  ['Code changes', 'diff layout'],
  ['Accounts', 'sign in user'],
  ['Projects', 'repository'],
  ['Reading order from your agent', 'skill ai'],
  ['Experimental', 'tabs try beta'],
  ['Version', 'update'],
] as const

const themeWords = { oled: 'colour dark', light: 'colour white', lavender: 'colour purple' }

/** The choices but the one that is on now. */
const others = <T extends string>(kind: string, title: string, all: readonly (readonly [T, string, string])[], now: T | undefined, pick: (value: T) => void): Extra[] =>
  all.filter(([value]) => value !== now).map(([value, name, words]) => ({ id: `${kind}:${value}`, name: `${title}: ${name}`, words, run: () => pick(value) }))

/** `list`: the account of the list. Undefined in a merge request, where the account cannot be chosen. `tabs`: the experiment, by the name of its switch. */
export function appActions(settings: (part?: string) => void, list: string | undefined, tabs: { title: string; turn(on: boolean): void }): Extra[] {
  return [
    { id: 'settings', name: 'Settings', words: 'preferences', run: () => settings() },
    ...parts.map(([part, words]) => ({ id: `settings:${part}`, name: `Settings: ${part}`, words, run: () => settings(part) })),
    ...others('theme', 'Theme', themes.map((t) => [t.id, t.name, themeWords[t.id]] as const), currentTheme(), chooseTheme),
    ...others('text', 'Text size', textSizes.map((s) => [s.id, s.name, 'font zoom'] as const), textSizeOf(localStorage.getItem('textSize')), chooseTextSize),
    ...others('files', 'Open files in', [['order', 'Reading order', 'file list'], ['tree', 'File tree', 'file list folders']], stored('fileList', ['order', 'tree']), (v) => chooseStored('fileList', v)),
    // A narrow window shows code inline, whatever is stored. So there both are offered.
    ...(canChooseLayout() ? others('layout', 'Code changes', [['split', 'Side by side', 'diff split'], ['unified', 'Inline', 'diff unified']], wideWindow.matches ? stored('layout', ['split', 'unified']) : undefined, chooseLayout) : []),
    ...others('tabs', tabs.title, [['on', 'On', 'experimental'], ['off', 'Off', 'experimental']], tabsOn() ? 'on' : 'off', (v) => tabs.turn(v === 'on')),
    { id: 'updates', name: 'Check for updates', words: 'upgrade version', run: () => window.cairn.checkForUpdates() },
    ...(list === undefined ? [] : inPlay(accountsNow()).flatMap((a) => (a.key === list || !a.user ? [] : [{ id: `account:${a.key}`, name: `Switch to @${a.user.username}`, words: `account ${a.host}`, run: () => choose(a.key) }]))),
  ]
}
