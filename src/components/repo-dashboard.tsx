import { Fragment, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { fetchRepositoryReadme, fetchRepositoryTree, GitHubClientError } from '../features/github/client'
import { countWords } from '../features/repos/scoring'
import { columns, files, reportFor, readSnapshot, type Report } from '../features/repos/health'
import type { Scan } from '../lib/scans'
import { Detail } from './health-detail'
import { Markdown } from './markdown'
import './health.css'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { RepoRecord } from '../types/repo'
import {
  fixFirst,
  NEEDS_WORK_SCORE,
  READY_SCORE,
  relativeDate,
  selectRepos,
  summarize,
  type DashboardFilter,
  type DashboardSort,
} from '../features/repos/dashboard'
import { Button, Muted, Spinner, TextField } from './ui'

type Props = {
  snapshot?: Map<string, Report>
  setSnapshot: (map?: Map<string, Report>) => void
  githubToken: string
  scans: Record<number, Scan>
  onScan: (repo: RepoRecord, scan: Scan) => void
  repos: RepoRecord[]
  activeRepoId: number | null
  isLoading: boolean
  onSelect: (repo: RepoRecord) => void
  onRefresh: () => void
}

/** Tile accents follow the Midnight look: violet for totals, rose, amber and teal for state. */
const TILES: Array<{
  filter: DashboardFilter
  label: string
  count: (s: ReturnType<typeof summarize>) => number
  accent: string
  number: string
}> = [
  {
    filter: 'all',
    label: 'repos, public and private',
    count: (s) => s.total,
    accent: 'border-t-violet-500',
    number: '',
  },
  {
    filter: 'needs-work',
    label: `score under ${NEEDS_WORK_SCORE}`,
    count: (s) => s.needsWork,
    accent: 'border-t-rose-400',
    number: 'text-rose-600 dark:text-rose-300',
  },
  {
    filter: 'no-live-link',
    label: 'no live link',
    count: (s) => s.noLiveLink,
    accent: 'border-t-amber-400',
    number: 'text-amber-700 dark:text-amber-300',
  },
  {
    filter: 'ready',
    label: `score ${READY_SCORE} or more`,
    count: (s) => s.ready,
    accent: 'border-t-teal-400',
    number: 'text-teal-700 dark:text-teal-300',
  },
]

const COLUMNS: Array<{ sort: DashboardSort | null; label: string; className?: string }> = [
  { sort: 'name', label: 'Repo' },
  { sort: 'score', label: 'Score', className: 'w-36' },
  { sort: null, label: 'Fix first' },
  { sort: 'stars', label: 'Stars', className: 'text-right' },
  { sort: 'updated', label: 'Updated' },
]

/**
 * The signed-in home screen: every repo the user can reach, scored, filterable
 * and sortable. Choosing a repo opens the quick-tidy steps for it.
 */
export function RepoDashboard({
  snapshot,
  setSnapshot,
  githubToken,
  scans,
  onScan,
  repos,
  activeRepoId,
  isLoading,
  onSelect,
  onRefresh,
}: Props) {
  const [filter, setFilter] = useState<DashboardFilter>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<DashboardSort>('score')
  const [ascending, setAscending] = useState(true)

  const summary = useMemo(() => summarize(repos), [repos])
  const selected = useMemo(
    () => selectRepos(repos, { filter, query, sort, ascending }),
    [repos, filter, query, sort, ascending],
  )

  const [wide, setWide] = useState(!!snapshot)
  const [extra, setExtra] = useState('')
  const [open, setOpen] = useState<number>()
  const [facet, setFacet] = useState('All')

  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const task = useRef<AbortController | null>(null)
  useEffect(() => () => task.current?.abort(), [])
  const reports = useMemo(
    () =>
      new Map(repos.map((r) => [r.id, snapshot?.get(r.fullName.toLowerCase()) ?? reportFor(r, scans[r.id])])),
    [repos, scans, snapshot],
  )
  const [pages, setPages] = useState<{ repo: RepoRecord; report: Report; readme?: string }[]>([])
  useEffect(() => {
    if (!pages.length) return
    const timer = window.setTimeout(() => {
      window.print()
      setPages([])
    }, 100)
    return () => clearTimeout(timer)
  }, [pages])
  const shown = selected.filter((repo) => {
    const cells = reports.get(repo.id)!.cells
    switch (facet) {
      case 'Public':
        return !repo.private
      case 'Private':
        return repo.private
      case 'Archived':
        return repo.isArchived
      case 'Unscanned':
        return cells.Health === undefined
      case 'Database':
        return !!cells.Database
      case 'Vercel':
        return String(cells.Deploy).startsWith('Vercel') || /\.vercel\.app/i.test(repo.homepage)
      case 'npm findings':
        return Number(cells.npm) > 0
      case 'All':
        return true
      default:
        return cells[facet.slice(8)] === 0
    }
  })
  if (extra)
    shown.sort((a, b) => {
      const x = reports.get(a.id)!.cells[extra],
        y = reports.get(b.id)!.cells[extra]
      if (x === y) return 0
      if (x === undefined) return 1
      if (y === undefined) return -1
      return (x > y ? 1 : -1) * (ascending ? 1 : -1)
    })

  async function run(rows: RepoRecord[], mode: 'scan' | 'summary' | 'readme') {
    const controller = new AbortController()
    task.current = controller
    const signal = controller.signal
    const output: typeof pages = []
    const failures: string[] = []
    setBusy(true)
    try {
      for (const repo of rows) {
        if (signal.aborted) return
        const report = reports.get(repo.id)!
        const [owner, name] = repo.fullName.split('/')
        if (mode === 'summary') {
          output.push({ repo, report })
          continue
        }
        setStatus(`${rows.indexOf(repo) + 1} / ${rows.length} · ${repo.name}`)
        try {
          const readme = await fetchRepositoryReadme(owner, name, githubToken, signal)
          if (mode === 'readme') {
            output.push({ repo, report, readme: readme?.decodedContent || 'No README found.' })
            continue
          }
          const tree = await fetchRepositoryTree(owner, name, repo.defaultBranch, githubToken, signal)
          const tags = await fetch(`https://api.github.com/repos/${owner}/${name}/tags?per_page=1`, {
            signal,
            headers: { Authorization: 'Bearer ' + githubToken },
            cache: 'no-store',
          })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null)
          if (!signal.aborted)
            onScan(repo, {
              words: countWords(readme?.decodedContent ?? ''),
              paths: tree.entries.map((e) => e.path),
              truncated: tree.isTruncated,
              updatedAt: repo.updatedAt,
              checkedAt: new Date().toISOString(),
              tags: Array.isArray(tags) ? tags.length > 0 : undefined,
            })
        } catch (e) {
          if (signal.aborted) return
          failures.push(name)
          if (mode === 'readme') output.push({ repo, report, readme: 'README unavailable.' })
          if (e instanceof GitHubClientError && [401, 403, 429].includes(e.status)) {
            setStatus(e.message)
            return
          }
        }
      }
      if (!signal.aborted) {
        setPages(output)
        setStatus(
          failures.length
            ? 'Unavailable · ' + failures.join(', ')
            : mode === 'scan'
              ? `Scanned ${rows.length} repos.`
              : '',
        )
      }
    } finally {
      if (signal.aborted) setStatus('Canceled')
      setBusy(false)
    }
  }

  function actions(rows: RepoRecord[]) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy || !rows.length || !!snapshot || isLoading}
          onClick={() => void run(rows, 'scan')}
        >
          Scan files ({rows.length})
        </Button>
        <Button disabled={busy || !rows.length} onClick={() => void run(rows, 'summary')}>
          Print summary
        </Button>
        <Button disabled={busy || !rows.length} onClick={() => void run(rows, 'readme')}>
          Print with README
        </Button>
      </div>
    )
  }
  const measured = shown
    .map((repo) => reports.get(repo.id)!.cells.Overall)
    .filter((n): n is number => typeof n === 'number')
  function sortBy(next: DashboardSort) {
    setExtra('')
    if (next === sort) {
      setAscending((value) => !value)
      return
    }
    setSort(next)
    // Names read best A to Z; everything else is most useful biggest or newest first,
    // except score, where the repos needing work come first.
    setAscending(next === 'name' || next === 'score')
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Your repos</h2>
          <p className="text-sm">
            <Muted>
              {isLoading && repos.length === 0
                ? 'Loading your repositories…'
                : `${summary.total} repos, ${summary.private} of them private.`}
            </Muted>
          </p>
        </div>
        <Button onClick={onRefresh} disabled={busy || isLoading} aria-label="Rescan repositories">
          {isLoading ? <Spinner className="h-4 w-4" /> : 'Rescan'}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {TILES.map((tile) => {
          const isOn = filter === tile.filter
          return (
            <button
              key={tile.filter}
              type="button"
              aria-pressed={isOn}
              onClick={() => setFilter(isOn ? 'all' : tile.filter)}
              className={`min-h-11 rounded-2xl border border-t-4 bg-white px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 dark:bg-white/[0.04] ${tile.accent} ${
                isOn
                  ? 'border-x-violet-400 border-b-violet-400 ring-1 ring-violet-400 dark:border-x-violet-400/60 dark:border-b-violet-400/60'
                  : 'border-x-slate-200 border-b-slate-200 dark:border-x-white/[0.08] dark:border-b-white/[0.08]'
              }`}
            >
              <span className={`block text-2xl font-extrabold tabular-nums ${tile.number}`}>
                {tile.count(summary)}
              </span>
              <span className="block text-xs">
                <Muted>{tile.label}</Muted>
              </span>
            </button>
          )
        })}
      </div>

      <TextField
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search by name, description, language or topic"
        aria-label="Search repositories"
      />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select
          className="min-h-11 max-w-full rounded-xl border border-slate-400/50 bg-[var(--app-bg)] px-2"
          aria-label="Filter repositories"
          value={facet}
          onChange={(e) => setFacet(e.target.value)}
        >
          {[
            'All',
            'Public',
            'Private',
            'Archived',
            'Unscanned',
            'Database',
            'Vercel',
            'npm findings',
            ...files.map((name) => 'Missing ' + name),
          ].map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <Button
          aria-pressed={wide}
          onClick={() => {
            setWide(!wide)
            setExtra('')
          }}
        >
          {wide ? 'Compact view' : 'Health matrix'}
        </Button>
        <span>
          {shown.length} of {repos.length}
        </span>
        <details className="basis-full">
          <summary className="cursor-pointer py-2 font-semibold">Scan, import &amp; print</summary>
          {actions(shown)}
          <p className="my-2 text-xs">
            Actions apply to filtered repos. File scans read GitHub trees, tags and READMEs. Each report
            starts on a fresh page. Printing with READMEs fetches current text, including private content.
          </p>
          {snapshot ? (
            <Button
              onClick={() => {
                setSnapshot(undefined)
                setStatus('')
                setFacet('All')
              }}
            >
              Clear snapshot
            </Button>
          ) : (
            <label className="block text-sm">
              Import health dashboard data.json locally
              <input
                className="block w-full py-2"
                type="file"
                accept=".json"
                disabled={busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  e.target.value = ''
                  try {
                    if (file.size > 10000000) throw Error()
                    const map = readSnapshot(JSON.parse(await file.text()))
                    const matches = repos.filter((r) => map.has(r.fullName.toLowerCase())).length
                    if (!matches) throw Error()
                    setSnapshot(map)
                    setWide(true)
                    setStatus('')
                  } catch {
                    setStatus('Choose a matching dashboard data.json under 10 MB.')
                  }
                }}
              />
            </label>
          )}
        </details>
        {busy && <Button onClick={() => task.current?.abort()}>Cancel</Button>}
        <span role="status" className="break-all">
          {status}
        </span>
      </div>
      {snapshot && (
        <p className="text-sm font-semibold">
          Historical health data for {repos.filter((r) => snapshot.has(r.fullName.toLowerCase())).length}{' '}
          matched repositories. GitTidy scores and unmatched rows use current data.
        </p>
      )}
      {wide && (
        <p className="text-xs">
          {measured.length > 0 && (
            <span className="mb-3 block">
              <strong>
                Overall scores · {measured.length} measured · {shown.length - measured.length} unknown
              </strong>
              <span className="mt-2 grid gap-2 sm:grid-cols-3">
                {[
                  ['Below 50', 0, 50, 'bg-rose-500'],
                  ['50–69', 50, 70, 'bg-amber-500'],
                  ['70–100', 70, 101, 'bg-teal-500'],
                ].map(([label, low, high, color]) => {
                  const n = measured.filter((v) => v >= Number(low) && v < Number(high)).length
                  return (
                    <span key={label} className="block">
                      {label} · {n}
                      <span className="mt-1 block h-2 overflow-hidden rounded-full bg-slate-500/20">
                        <span
                          className={`block h-full ${color}`}
                          style={{ width: (n / measured.length) * 100 + '%' }}
                        />
                      </span>
                    </span>
                  )
                })}
              </span>
            </span>
          )}
          Scroll for more columns. ✓ Present · × Missing · — Unknown. Live health measures file hygiene and
          test coverage signals. Completeness measures presentation and supporting files. Overall averages
          both. Stack and database are inferred from filenames. Vercel states and npm counts require a
          snapshot.
        </p>
      )}
      {isLoading && repos.length === 0 ? (
        <p className="flex min-h-24 items-center justify-center gap-2 text-sm">
          <Spinner className="h-4 w-4" /> <Muted>Reading your repositories…</Muted>
        </p>
      ) : shown.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm dark:border-white/15">
          <Muted>No repos match. Clear the search or pick another tile.</Muted>
        </p>
      ) : (
        // Wide on purpose: on a phone the table scrolls inside its own box, never the page.
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-white/[0.03]">
          <table className={`w-full border-collapse text-sm ${wide ? 'min-w-[960px]' : 'compact-health'}`}>
            <thead>
              <tr className="text-left text-xs text-slate-600 dark:text-slate-400">
                {COLUMNS.map((column) => (
                  <th
                    key={column.label}
                    scope="col"
                    className={`px-3 font-semibold ${column.className ?? ''}`}
                    aria-sort={
                      !extra && column.sort && column.sort === sort
                        ? ascending
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    }
                  >
                    {column.sort ? (
                      <button
                        type="button"
                        onClick={() => sortBy(column.sort as DashboardSort)}
                        className="inline-flex min-h-11 items-center gap-1 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                      >
                        {column.label}
                        <span aria-hidden="true" className="text-[10px]">
                          {!extra && column.sort === sort ? (ascending ? '▲' : '▼') : ''}
                        </span>
                      </button>
                    ) : (
                      <span className="inline-flex min-h-11 items-center">{column.label}</span>
                    )}
                  </th>
                ))}
                {wide &&
                  columns.map((key) => (
                    <th
                      scope="col"
                      key={key}
                      aria-sort={extra === key ? (ascending ? 'ascending' : 'descending') : 'none'}
                    >
                      <button
                        className="min-h-11 whitespace-nowrap px-2"
                        onClick={() => {
                          setExtra(key)
                          setAscending(extra === key ? !ascending : false)
                        }}
                      >
                        {key} {extra === key ? (ascending ? '↑' : '↓') : ''}
                      </button>
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((repo) => (
                <Fragment key={repo.id}>
                  <tr
                    className={`border-t border-slate-200 align-middle dark:border-white/[0.06] ${
                      repo.id === activeRepoId ? 'bg-violet-50 dark:bg-violet-500/10' : ''
                    }`}
                  >
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onSelect(repo)}
                        className="flex min-h-11 w-full flex-col [overflow-wrap:anywhere] items-start justify-center rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                      >
                        <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                          {repo.name}
                          {repo.private ? <Tag tone="violet">Private</Tag> : null}
                          {repo.isArchived ? <Tag>Archived</Tag> : null}
                          {repo.isFork ? <Tag>Fork</Tag> : null}
                        </span>
                        <span className="line-clamp-1 max-w-full sm:max-w-[22rem] text-xs">
                          <Muted>{repo.description || 'No description'}</Muted>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="min-h-11 text-xs font-semibold text-violet-700 dark:text-violet-300"
                        aria-expanded={open === repo.id}
                        onClick={() => setOpen(open === repo.id ? undefined : repo.id)}
                      >
                        {open === repo.id ? '▾ Hide details' : '▸ Details'}
                      </button>
                      {snapshot?.has(repo.fullName.toLowerCase()) && (
                        <span className="ml-2 text-xs">Snapshot {reports.get(repo.id)?.date}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <ScoreBar score={repo.score} />
                    </td>
                    <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{fixFirst(repo)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{repo.stars ?? 0}</td>
                    <td className="whitespace-nowrap px-3 py-2">
                      <Muted>{relativeDate(repo.updatedAt)}</Muted>
                    </td>
                    {wide &&
                      columns.map((key) => {
                        const value = reports.get(repo.id)!.cells[key]
                        return (
                          <td className="whitespace-nowrap px-2 text-center text-xs" key={key}>
                            {files.includes(key) && value !== undefined ? (
                              <span
                                className={
                                  value
                                    ? 'text-teal-700 dark:text-teal-300'
                                    : 'text-rose-700 dark:text-rose-300'
                                }
                                aria-label={value ? 'Present' : 'Missing'}
                              >
                                {value ? '✓' : '×'}
                              </span>
                            ) : ['Overall', 'Health', 'Complete'].includes(key) &&
                              typeof value === 'number' ? (
                              <ScoreBar score={value} />
                            ) : (
                              (value ?? '—')
                            )}
                          </td>
                        )
                      })}
                  </tr>
                  {open === repo.id && (
                    <tr>
                      <td className="health-detail" colSpan={COLUMNS.length + (wide ? columns.length : 0)}>
                        <div className="sticky left-0 grid w-full max-w-[min(54rem,calc(100vw-5rem))] gap-4 p-3">
                          <Detail repo={repo} report={reports.get(repo.id)!} />
                          {actions([repo])}
                          <Button variant="primary" onClick={() => onSelect(repo)}>
                            Tidy this repo
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs">
        <Muted>Scores include the README once you open or scan a repo. Select a repo name to edit it.</Muted>
      </p>
      {pages.length > 0 &&
        createPortal(
          <div className="health-print">
            {pages.map(({ repo, report, readme }) => (
              <article key={repo.id}>
                <h2>
                  GitTidy · {repo.fullName} · {repo.score}/100
                </h2>
                {snapshot?.has(repo.fullName.toLowerCase()) && (
                  <p>Historical health snapshot · {report.date}</p>
                )}
                <Detail repo={repo} report={report} />
                {readme && (
                  <>
                    <h2>Current README</h2>
                    <Markdown>{readme}</Markdown>
                  </>
                )}
              </article>
            ))}
          </div>,
          document.body,
        )}
    </div>
  )
}

function ScoreBar({ score }: { score: number }) {
  const color =
    score >= READY_SCORE
      ? 'bg-teal-500 dark:bg-teal-400'
      : score >= NEEDS_WORK_SCORE
        ? 'bg-amber-500 dark:bg-amber-400'
        : 'bg-rose-500 dark:bg-rose-400'
  return (
    <div className="flex items-center gap-2" aria-label={`Score ${score} out of 100`}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${score}%` }} />
      </div>
      <span className="w-7 text-right font-semibold tabular-nums">{score}</span>
    </div>
  )
}

function Tag({ children, tone }: { children: ReactNode; tone?: 'violet' }) {
  return (
    <span
      className={`rounded border px-1 text-[10px] font-semibold uppercase tracking-wide ${
        tone === 'violet'
          ? 'border-violet-400 text-violet-700 dark:text-violet-300'
          : 'border-slate-300 text-slate-600 dark:border-white/20 dark:text-slate-400'
      }`}
    >
      {children}
    </span>
  )
}
