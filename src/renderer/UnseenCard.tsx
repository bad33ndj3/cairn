import { hasUnseen } from '../shared/unseen'
import { lineName } from './review-context'
import { StateCard } from './StateCard'

const many = 10
/** Above a file: its changed lines that can read in another way than a computer reads them. */
export function UnseenCard({ path, lines, go }: { path: string; lines: number[]; go(line: number): void }) {
  const inName = hasUnseen(path)
  if (!inName && !lines.length) return
  return (
    <StateCard icon="warn" tone="attention" label="Hidden characters" head="This file has hidden characters">
      <p>{inName && lines.length ? 'Its name and changed lines have' : inName ? 'Its name has' : 'Changed lines have'} characters that you cannot see, or that change the order of the text on the screen. A computer can read something else than you do.</p>
      {lines.length > 0 && (
        <p className="reason-links small">
          <span className="muted">Look at</span>
          {lines.slice(0, many).map((line) => <button key={line} className="btn-link" onClick={() => go(line)}>{lineName(line, line)}</button>)}
          {lines.length > many && <span className="muted">and {lines.length - many} more</span>}
        </p>
      )}
    </StateCard>
  )
}
