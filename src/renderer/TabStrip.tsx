import { useCallback, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { keyOf } from '../shared/link'
import { fitting, step, tabKey, type Tab } from '../shared/tabs'
import { AccountContext, callsOf, useNamed, useWords } from './account'

const mac = navigator.platform.startsWith('Mac')

/**
 * The open merge requests in the band, and their keys. A title is text of somebody else.
 * `current`: the tab on the screen. `waiting`: the one that the user asked for and that is not there yet. `slow`: that one takes long.
 */
export function TabStrip({ tabs, current, waiting, slow, onGo, onClose }: { tabs: readonly Tab[]; current?: string; waiting(): string | undefined; slow?: string; onGo(tab: Tab): void; onClose(tab: Tab): void }) {
  const service = useWords()
  const [width, setWidth] = useState(0)
  const row = useRef<HTMLUListElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  /** By account and merge request, from the list of recent ones on this computer. */
  const [left, setLeft] = useState<Record<string, number>>({})
  const shown = fitting(tabs, current, width)
  const hidden = tabs.filter((t) => !shown.includes(t))

  const press = useRef<(event: KeyboardEvent) => void>(undefined)
  press.current = (event) => {
    const now = waiting() ?? current
    const busy = !!document.querySelector('dialog[open]')
    if (event.key === 'Tab' && event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      event.stopPropagation()
      const next = !busy && step(tabs, now, event.shiftKey ? -1 : 1)
      if (next) onGo(next)
    } else if (event.key.toLowerCase() === 'w' && (mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey) && !event.altKey && !event.shiftKey) {
      const tab = tabs.find((t) => tabKey(t) === now)
      // Without a tab on the screen the key does what it always did.
      if (!tab) return
      event.preventDefault()
      event.stopPropagation()
      if (!busy && !event.repeat) onClose(tab)
    }
  }
  const watch = useCallback((strip: HTMLElement) => {
    setWidth(strip.clientWidth)
    const size = new ResizeObserver(() => setWidth(strip.clientWidth))
    size.observe(strip)
    const listen = (event: KeyboardEvent) => press.current?.(event)
    addEventListener('keydown', listen, true)
    return () => {
      size.disconnect()
      removeEventListener('keydown', listen, true)
    }
  }, [])

  /** The button goes with its tab. The focus goes to the tab that took its place. */
  const close = (tab: Tab) => {
    const at = shown.indexOf(tab)
    const places = row.current!.closest('.band')!.querySelector<HTMLElement>('.band-places > button')
    flushSync(() => onClose(tab))
    const next = row.current?.querySelectorAll<HTMLElement>('.mr-tab-name')
    if (next?.length) next[Math.min(at, next.length - 1)].focus()
    else if (document.activeElement === document.body) places?.focus()
  }
  const count = async () => {
    const found = await Promise.all([...new Set(hidden.map((t) => t.account))].map(async (account) => {
      const recent = await callsOf(account).recent()
      return recent.ok ? recent.value.flatMap((r) => (r.files === undefined ? [] : [[tabKey({ account, ref: r.ref }), r.files - (r.viewed ?? 0)] as const])) : []
    }))
    setLeft(Object.fromEntries(found.flat()))
  }
  const at = tabs.findIndex((t) => tabKey(t) === current)
  const opening = tabs.find((t) => tabKey(t) === slow)
  const said = opening ? `Opening ${opening.title}` : at < 0 ? `${tabs.length} ${tabs.length === 1 ? 'tab' : 'tabs'}` : `${tabs[at].title}, tab ${at + 1} of ${tabs.length}`
  return (
    <>
      <span className="band-rule" aria-hidden />
      <nav className="mr-tabs" aria-label={`Open ${service.thing}s`} ref={watch}>
        <ul ref={row}>
          {shown.map((tab) => {
            const key = tabKey(tab)
            return <AccountContext key={key} value={tab.account}><One tab={tab} current={key === current} slow={key === slow} onGo={onGo} onClose={onClose} onCross={close} /></AccountContext>
          })}
        </ul>
        {hidden.length > 0 && (
          <>
            <button className="band-button mr-tabs-more" popoverTarget="more-tabs" title={`${hidden.length} more open ${service.thing}s`}>
              {hidden.length} more
              <svg viewBox="0 0 24 24" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
            </button>
            <div className="panel account-menu mr-tabs-menu" id="more-tabs" popover="auto" role="group" aria-label={`More open ${service.thing}s`} ref={menu} onToggle={(event) => event.newState === 'open' && void count()}>
              {hidden.map((tab) => {
                const key = tabKey(tab)
                return (
                  <button key={key} title={tab.title} onClick={() => (menu.current?.hidePopover(), onGo(tab))}>
                    <span className="account-row">
                      <bdi className="cut">{tab.title}</bdi>
                      <AccountContext value={tab.account}><Where tab={tab} left={left[key]} /></AccountContext>
                    </span>
                  </button>
                )
              })}
            </div>
          </>
        )}
        <p className="unseen" role="status">{said}</p>
      </nav>
    </>
  )
}

function One({ tab, current, slow, onGo, onClose, onCross }: { tab: Tab; current: boolean; slow: boolean; onGo(tab: Tab): void; onClose(tab: Tab): void; onCross(tab: Tab): void }) {
  const service = useWords()
  const named = useNamed()
  return (
    <li className="mr-tab" data-tab={keyOf(tab.ref)} onAuxClick={(event) => event.button === 1 && onClose(tab)}>
      <button className="band-button mr-tab-name" aria-current={current ? 'page' : undefined} title={`${tab.title} · ${tab.ref.project}${service.sign}${tab.ref.iid}${named ? ` · ${named}` : ''}`} onClick={() => onGo(tab)}>
        {slow ? 'Opening' : <bdi className="cut">{tab.title}</bdi>}
      </button>
      <button className="band-button mr-tab-close" aria-label={`Close ${tab.title}`} title="Close this tab" onClick={() => onCross(tab)}>
        <svg viewBox="0 0 24 24" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
    </li>
  )
}

function Where({ tab, left }: { tab: Tab; left?: number }) {
  const service = useWords()
  const named = useNamed()
  return <span className="muted small cut">{tab.ref.project}{service.sign}{tab.ref.iid}{named && ` · ${named}`}{left !== undefined && ` · ${left ? `${left} ${left === 1 ? 'file' : 'files'} left` : 'all files viewed'}`}</span>
}
