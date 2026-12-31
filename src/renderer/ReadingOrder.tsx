import { StateCard, StateIcon } from './StateCard'
import type { ReactNode } from 'react'
import { pathOf, shortName } from '../shared/order'
import { outdated, type Level, type Lines, type OrderWarning, type ReadingOrder, type Reason, type SkippedStep } from '../shared/reading-order'
import type { Snapshot } from '../shared/types'
import { useWords } from './account'
import { Text } from './render'
import { lineName, useReview } from './review-context'

export const LevelLabel = ({ level }: { level: Level }) => <span className={`level level-${level}`}>{level}</span>

const names = (lines: Lines[]) => lines.map((l) => lineName(l.start, l.end)).join(', ')
const capital = (text: string) => text[0].toUpperCase() + text.slice(1)

/** One reason of the author. `at` names the lines it stands beside. */
export function ReasonCard({ reason, at }: { reason: Reason; at?: Lines }) {
  const { text } = useReview()
  const lines = at ? [at] : reason.lines
  return (
    <div className="card card-body reason" role="note" aria-label={`Reason from the description${lines.length ? `, ${names(lines)}` : ''}`}>
      <p className="reason-head">
        <LevelLabel level={reason.level} />
        {lines.length > 0 && <span>{capital(names(lines))}</span>}
        <span className="muted">from the description</span>
      </p>
      <Text text={reason.text} c={text} />
    </div>
  )
}

/** The reasons about the whole file, and links to the reasons that stand beside their lines. */
export function TopReasons({ reasons, beside = [] }: { reasons: Reason[]; beside?: { name: string; level: Level; go(): void }[] }) {
  if (!reasons.length && !beside.length) return
  return (
    <section className="reasons" aria-label="Why to read this file">
      {reasons.map((reason, i) => <ReasonCard key={i} reason={reason} />)}
      {beside.length > 0 && (
        <p className="reason-links small">
          <span className="muted">{reasons.length ? 'Also look at' : 'Look at'}</span>
          {beside.map((b, i) => <span key={i}><button className="btn-link" onClick={b.go}>{b.name}</button> <LevelLabel level={b.level} /></span>)}
        </p>
      )}
    </section>
  )
}

const short = (commit: string) => commit.slice(0, 8)

/** Above the file list, or above the file when the list is hidden. */
export function OutdatedOrder({ order, snapshot }: { order: ReadingOrder; snapshot: Snapshot }) {
  const old = outdated(order, snapshot.refs.head, snapshot.commits)
  if (!old) return
  return (
    <StateCard icon="warn" tone="attention" label="Outdated reading order" head={<>This order was written for <code>{short(old.commit)}</code></>}>
      {'newer' in old ? `${old.newer === 1 ? 'There is 1 newer commit' : `There are ${old.newer} newer commits`}, so it can be out of date.`
        : old.gone ? 'That commit is no longer in this branch, so the order can be out of date.'
          : 'That is not the latest commit, so the order can be out of date.'}
    </StateCard>
  )
}

/** Where the reading-order skill lives until Settings shows it. */
export const skillPage = 'https://github.com/bad33ndj3/cairn/tree/main/skills/reading-order'

/** Above the file list when the description has no reading order at all. Nothing is wrong, so it is one line until the user opens it. */
export function NoOrder({ order }: { order: ReadingOrder }) {
  if (order.from !== 'cairn' || order.warnings.length || order.skipped.length) return
  return (
    <details className="no-order">
      <summary>
        <StateIcon icon="info" tone="muted" />
        No reading order
        <svg className="chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
      </summary>
      <div className="no-order-body">
        <p>There is no reading order in the description. Files are in cairn's order: OpenSpec first, then by path. Your coding agent can add a reading order.</p>
        <button className="btn-small" onClick={() => window.cairn.openLink(skillPage)}>Get the skill</button>
      </div>
    </details>
  )
}

const own = 'cairn made its own order.'
const warnings: Record<OrderWarning, string> = {
  'two-blocks': 'The description has more than one reading order. cairn uses the first.',
  empty: `The reading order in the description has no step that cairn can read. ${own}`,
  unfinished: `The reading order in the description has no end line. ${own}`,
  version: `The reading order in the description is made for another version of cairn. ${own}`,
  'no-commit': 'The reading order does not say for which commit it was written. It may be outdated.',
}

function whySkipped({ step, why, path, level }: SkippedStep): ReactNode {
  const name = path && <code>{path}</code>
  return {
    format: <>Step {step} is not written as a step.</>,
    heading: <>A heading without files is not used.</>,
    level: <>Step {step} has an unknown level, “{level}”: {name}</>,
    reason: <>Step {step} has no reason: {name}</>,
    'not-changed': <>Step {step} names {name}, but that file is not changed.</>,
    'too-many': <>Step {step} is one too many for {name}.</>,
  }[why]
}

/** What is wrong with the reading order in the description. */
export function OrderProblems({ order }: { order: ReadingOrder }) {
  const skipped = order.skipped.filter((s) => !s.heading)
  const missing = order.skipped.filter((s) => s.heading)
  if (!order.warnings.length && !order.skipped.length) return
  return (
    <div className="order-problems small">
      {missing.slice(0, 20).map((s, i) => (
        <StateCard key={i} label="Skipped step" icon="warn" tone="attention" head={`Skipped “${s.heading}”`}>
          <code>{s.path}</code> is not changed. Read the other files at the end of the list.
          <p className="skipped-words muted">{s.words}</p>
        </StateCard>
      ))}
      {missing.length > 20 && <p>And {missing.length - 20} more steps with missing files.</p>}
      {order.warnings.map((w) => <p key={w}>{warnings[w]}</p>)}
      {skipped.length > 0 && (
        <details>
          <summary>{skipped.length} {skipped.length === 1 ? 'step' : 'steps'} of the reading order {skipped.length === 1 ? 'was' : 'were'} skipped</summary>
          <ul>
            {skipped.slice(0, 20).map((s, i) => <li key={i}>{whySkipped(s)}<p className="skipped-words muted">{s.words}</p></li>)}
            {skipped.length > 20 && <li>And {skipped.length - 20} more.</li>}
          </ul>
        </details>
      )}
    </div>
  )
}

/** In the conversation: what there is to read, how far the user is, and where to go on. */
export function OrderCard({ order, viewed, next, together, onNext, openThreads, pending, complete, settled, quiet, onLeave }: {
  order: ReadingOrder
  viewed: number
  /** The path to go on with. */
  next?: string
  /** It is the page of a group, with these words. */
  together?: string
  onNext(): void
  openThreads: number
  /** Comments that wait for the rest of the review. */
  pending: number
  /** GitLab gave every file. */
  complete: boolean
  /** The decision of the user, in the words of the header. Undefined while there is something to decide. */
  settled?: string
  /** Merge is the filled button beside this card. */
  quiet: boolean
  onLeave(): void
}) {
  const service = useWords()
  const total = order.files.length
  if (!total) return
  const high = order.files.filter((f) => f.level === 'high').length
  const file = order.files.find((f) => pathOf(f.file) === next)
  const parts = [
    order.from === 'description' ? 'from the description' : 'made by cairn',
    `${viewed} of ${total} viewed`,
    ...(high ? [`${high} high`] : []),
    ...(order.skipped.length ? [`${order.skipped.length} skipped`] : []),
  ]
  return (
    <section className="card card-body order-card" aria-label="Reading order">
      <div>
        <h2>Reading order</h2>
        <p className="muted small">{parts.join(' · ')}</p>
      </div>
      {file ? (
        <button className="btn-primary" title={next} onClick={onNext}>{viewed || file.number > 1 ? 'Continue at' : 'Start with'} {file.number}. {together ?? shortName(next!).name}</button>
      ) : (
        <>
          <p role="status">
            {settled && `${settled.replace(/\.$/, '')}. `}
            {complete ? `You viewed all ${total} files.` : `You viewed the ${total} files that ${service.name} gave. The list is not complete.`}{' '}
            {openThreads === 0 ? 'No thread is open.' : openThreads === 1 ? '1 thread is still open.' : `${openThreads} threads are still open.`}{' '}
            {pending > 0 && `You have ${pending} pending ${pending === 1 ? 'comment' : 'comments'}.`}
          </p>
          {settled
            ? <button className={quiet ? 'btn' : 'btn-primary'} onClick={onLeave}>Back to {service.thing}s</button>
            : <button className="btn-primary" popoverTarget="finish">Finish review</button>}
        </>
      )}
    </section>
  )
}
