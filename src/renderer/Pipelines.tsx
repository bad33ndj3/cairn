import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ago } from '../shared/overview'
import { countLine, duration, firstJob, logPage, lookOf, lookWords, notRun, sourceWord, stagesOf, statusWord, type Look, type Stage } from '../shared/pipelines'
import type { Commit, Job, JobLog, MrRef, PipelineDetail, PipelineRow, Problem } from '../shared/types'
import { useCairn, useWords } from './account'

/** The icons of the design, one per look. */
const icons: Record<Look, string> = {
  passed: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M7 12l3 3 7-7',
  failed: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9l6 6m0-6-6 6',
  warning: 'M12 3 2 21h20ZM12 10v4m0 3v.2',
  running: 'M21 12a9 9 0 1 1-9-9M10 8l6 4-6 4Z',
  manual: 'M21 12a9 9 0 1 1-9-9M10 8l6 4-6 4Z',
  waiting: 'M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  skipped: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12h8',
}
/** An icon in the colour of its look. With a label it is an image for a screen reader; without, it only repeats the words next to it. */
export const StatusIcon = ({ look, label }: { look: Look; label?: string }) => (
  <svg className={`status-icon look-${look}`} viewBox="0 0 24 24" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
    <path d={icons[look]} />
  </svg>
)

const jobLink = (ref: MrRef, path: string) => `https://${ref.host}/${ref.project}/-/${path}`
const short = (sha: string) => sha.slice(0, 8)
type Detail = PipelineDetail | { problem: Problem }

/** The pipelines of a merge request: the chosen one with its stages, jobs and the log of a job, and below all pipelines. Read only. */
export function Pipelines({ mr: ref, rows, problem, commits, onAgain }: { mr: MrRef; rows?: PipelineRow[]; problem?: Problem; commits?: Commit[]; onAgain(): void }) {
  const cairn = useCairn()
  const [details, setDetails] = useState(new Map<number, Detail>())
  const service = useWords()
  const [chosen, setChosen] = useState<number>()
  const [job, setJob] = useState<number>()
  /** Goes up when the user wants cairn to ask for the jobs again. */
  const [again, setAgain] = useState(0)
  useEffect(() => {
    if (!rows) return
    let here = true
    setDetails(new Map())
    // The first 50 get their stages. An older pipeline is rarely the one to read.
    for (const row of rows.slice(0, 50)) {
      void cairn.pipeline(ref, row.id).then((a) => here && setDetails((now) => new Map(now).set(row.id, a.ok ? a.value : { problem: a.problem })))
    }
    return () => void (here = false)
  }, [rows, again])
  useEffect(() => {
    if (!rows || chosen === undefined || !rows.slice(50).some((row) => row.id === chosen)) return
    let here = true
    void cairn.pipeline(ref, chosen).then((a) => here && setDetails((now) => new Map(now).set(chosen, a.ok ? a.value : { problem: a.problem })))
    return () => void (here = false)
  }, [rows, again, chosen])

  if (problem && !rows) return <div className="page part-page" data-testid="pipelines"><Failed problem={problem} what="the pipelines" onAgain={onAgain} /></div>
  if (!rows) return <div className="page part-page" data-testid="pipelines"><p className="muted">Loading the pipelines…</p></div>
  if (!rows.length) return <div className="page part-page" data-testid="pipelines"><p className="muted part-empty">This {service.thing} has no pipelines.</p></div>

  const shown = rows.find((r) => r.id === chosen) ?? rows[0]
  const detail = details.get(shown.id)
  const stages = detail && 'jobs' in detail ? stagesOf(detail.jobs) : undefined
  const jobs = stages?.flatMap((s) => s.jobs) ?? []
  const open = jobs.find((j) => j.id === job) ?? (stages && firstJob(stages))
  const titleOf = (sha: string) => commits?.find((c) => c.id === sha)?.title
  const at = rows.indexOf(shown)
  const choose = (id: number) => {
    setChosen(id)
    setJob(undefined)
  }
  return (
    <div className="page part-page" data-testid="pipelines">
      <section className="pipe-box" aria-label={`Pipeline #${shown.id}`}>
        <div className="pipe-head">
          <span className={`pipe-badge look-${lookOf(shown.status)}`}><StatusIcon look={lookOf(shown.status)} />{statusWord(shown.status)}</span>
          <h2>Pipeline #{shown.id}</h2>
          <span className="muted pipe-about">
            {at === 0 ? `latest of ${rows.length}` : `${at + 1} of ${rows.length}`} · for <code>{short(shown.sha)}</code> {titleOf(shown.sha)}
            {detail && 'jobs' in detail && detail.seconds !== undefined && ` · ${duration(detail.seconds)}`} · {ago(shown.created)}
          </span>
          <button className="btn-small pipe-gitlab" onClick={() => window.cairn.openLink(jobLink(ref, `pipelines/${shown.id}`))}>Open in {service.name}</button>
        </div>
        {!detail ? <p className="muted pipe-part">Loading the jobs…</p> : 'problem' in detail ? <div className="pipe-part"><Failed problem={detail.problem} what="the jobs of this pipeline" onAgain={() => setAgain((n) => n + 1)} /></div> : !stages!.length ? <p className="muted pipe-part">This pipeline has no jobs.</p> : (
          <>
            <div className="stages pipe-part">
              {stages!.map((stage) => <StageColumn key={stage.name} stage={stage} open={open?.id} onJob={setJob} />)}
            </div>
            <div className="pipe-part job-part">
              {open ? (
                <>
                  <div className="job-head">
                    <h3>Job: {open.name}</h3>
                    <span className="muted">{open.stage}{open.seconds !== undefined && ` · ${duration(open.seconds)}`}</span>
                    <button className="btn-small" onClick={() => window.cairn.openLink(jobLink(ref, `jobs/${open.id}`))}>Open job in {service.name}</button>
                  </div>
                  <JobLogView key={open.id} mr={ref} job={open} reveal={open.id === job} />
                </>
              ) : <p className="muted">{jobs.every((j) => j.status === 'success') ? 'Every job passed' : countLine(jobs.map((j) => j.status === 'failed' && j.allowFailure ? 'failed (allowed)' : j.status))}. Choose a job to see its details.</p>}
            </div>
          </>
        )}
      </section>
      <div className="pipes-head">
        <h2>All pipelines</h2>
        <span className="pill">{rows.length}</span>
        <span className="muted pipes-count">{countLine(rows.map((r) => r.status))}</span>
      </div>
      <table className="pipes">
        <colgroup><col className="c-status" /><col className="c-id" /><col /><col className="c-stages" /><col className="c-time" /><col className="c-created" /></colgroup>
        <thead><tr><th>Status</th><th>Pipeline</th><th>Commit</th><th>Stages</th><th>Duration</th><th>Created</th></tr></thead>
        <tbody>
          {rows.map((row) => {
            const d = details.get(row.id)
            const own = d && 'jobs' in d ? stagesOf(d.jobs) : undefined
            const look = lookOf(row.status)
            return (
              <tr key={row.id} aria-current={row === shown ? 'true' : undefined}>
                <td><span className={`pipe-state look-${look}`}><StatusIcon look={look} />{statusWord(row.status)}</span></td>
                <td><button className="link-button" aria-label={`Show pipeline #${row.id}`} onClick={() => choose(row.id)}>#{row.id}</button> <span className="muted">{sourceWord(row.source, service)}</span></td>
                <td className="cut"><code>{short(row.sha)}</code> {titleOf(row.sha)}</td>
                <td>{own && <span className="stage-icons" role="img" aria-label={`Stages: ${own.map((s) => `${s.name} ${lookWords[s.look]}`).join(', ')}`}>{own.map((s) => <StatusIcon key={s.name} look={s.look} />)}</span>}</td>
                <td>{d && 'jobs' in d ? duration(d.seconds) : ''}</td>
                <td className="muted">{ago(row.created)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function StageColumn({ stage, open, onJob }: { stage: Stage; open?: number; onJob(id: number): void }) {
  return (
    <section className="stage" aria-label={`Stage ${stage.name}`}>
      <div className="stage-head"><StatusIcon look={stage.look} /><h3>{stage.name}</h3><span className="muted">{stage.passed}/{stage.jobs.length}</span></div>
      {stage.jobs.map((j) => {
        const look = lookOf(j.status, j.allowFailure)
        return (
          <button key={j.id} className="job" aria-pressed={j.id === open} onClick={() => onJob(j.id)}>
            <StatusIcon look={look} label={look === 'warning' ? 'failed, allowed to fail' : statusWord(j.status).toLowerCase()} />
            <span className="cut">{j.name}</span>
            <span className="muted job-time">{j.started ? duration(j.seconds) : statusWord(j.status).toLowerCase()}</span>
          </button>
        )
      })}
    </section>
  )
}

/**
 * The log of one job as plain text. It starts with the end, where a failure is, and loads earlier pages on request,
 * so a log of many thousands of lines never fills the window at once.
 */
function JobLogView({ mr: ref, job, reveal }: { mr: MrRef; job: Job; reveal: boolean }) {
  const cairn = useCairn()
  const why = notRun(job)
  const service = useWords()
  const [log, setLog] = useState<JobLog>()
  const [problem, setProblem] = useState<Problem>()
  const [loading, setLoading] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  /** How far the content was from the bottom before earlier lines came in. */
  const keep = useRef<number>(undefined)
  const load = async (before?: number) => {
    setLoading(true)
    setProblem(undefined)
    const answer = await cairn.jobLog(ref, job.id, before)
    setLoading(false)
    if (!answer.ok) return setProblem(answer.problem)
    if (before !== undefined && box.current) keep.current = box.current.scrollHeight - box.current.scrollTop
    setLog((now) => (before !== undefined && now ? { ...answer.value, lines: [...answer.value.lines, ...now.lines] } : answer.value))
  }
  useEffect(() => {
    if (!why) void load()
  }, [])
  useLayoutEffect(() => {
    const at = box.current
    if (!at || !log) return
    // The end first. After earlier lines, the line that was on top stays in place.
    const first = keep.current === undefined
    at.scrollTop = first ? at.scrollHeight : at.scrollHeight - keep.current!
    keep.current = undefined
    // A job the user chose comes into view. The one that opens with the tab leaves the pipeline on top.
    if (first && reveal) at.scrollIntoView({ block: 'nearest' })
  }, [log])
  useEffect(() => {
    if (why && reveal) box.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  if (why) return <div className="job-log job-not-run muted" role="status" ref={box}>{why}</div>
  if (problem && !log) return <Failed problem={problem} what="the log of this job" onAgain={() => void load()} />
  if (!log) return <p className="muted">Loading the log…</p>
  return (
    <>
      <div className="job-log" ref={box} role="log" aria-label={`Log of ${job.name}`} tabIndex={0} data-total={log.total}>
        {log.from > 0 ? (
          <button className="btn-small log-more" disabled={loading} onClick={() => void load(log.from)}>Show {Math.min(logPage, log.from)} earlier lines ({log.from} more)</button>
        ) : log.cut && <p className="muted log-cut">The start of this log is too large for cairn. Open the job in {service.name} to read it.</p>}
        {!log.lines.length && <p className="muted">This log is empty.</p>}
        {log.lines.map((line, i) => <div key={log.from + i} className={`log-line${line.tone ? ` ${line.tone}` : ''}`}>{line.text || ' '}</div>)}
      </div>
      {problem && <p className="part-problem" role="alert">{problem.message}</p>}
    </>
  )
}

/** A part that cairn could not get. The rest of the review still works. */
export function Failed({ problem, what, onAgain }: { problem: Problem; what: string; onAgain(): void }) {
  return (
    <div className="part-failed" role="alert">
      <StatusIcon look="warning" />
      <p>cairn could not get {what}. {problem.message}</p>
      <button className="btn-small" onClick={onAgain}>Try again</button>
    </div>
  )
}
