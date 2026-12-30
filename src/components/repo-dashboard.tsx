import { Fragment, useEffect, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { fetchRepositoryReadme, fetchRepositoryTree, GitHubClientError } from '../features/github/client'
import { countWords } from '../features/repos/scoring'
import { files, reportFor, readSnapshot, type Report } from '../features/repos/health'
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
import { readStored, writeStored } from '../lib/storage'
import { availableColumns, clampColumnWidth, COLUMN_PREFERENCES_KEY, defaultLayout, fitColumns, MAX_WIDTH, readColumnPreferences, type Column, type ColumnLayout, type LayoutKey } from '../features/repos/dashboard-columns'

const PHONE_QUERY = '(max-width: 639px)'
const phoneSnapshot = () => window.matchMedia(PHONE_QUERY).matches
function subscribePhone(listener: () => void) {
  const media = window.matchMedia(PHONE_QUERY)
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}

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
  const phone = useSyncExternalStore(subscribePhone, phoneSnapshot, () => false)
  const layoutKey: LayoutKey = `${wide ? 'matrix' : 'compact'}-${phone ? 'phone' : 'desktop'}`
  const [preferences, setPreferences] = useState(() => readColumnPreferences(readStored(COLUMN_PREFERENCES_KEY)))
  const layout = preferences[layoutKey] ?? defaultLayout(layoutKey)
  const [tableHost, setTableHost] = useState<HTMLDivElement | null>(null)
  const [tableSpace, setTableSpace] = useState(0)
  const visibleColumns = fitColumns(layoutKey, layout, tableSpace)
  const [resizeTarget, setResizeTarget] = useState('repo')
  const resizeSelection = visibleColumns.find(({ id }) => id === resizeTarget) ?? visibleColumns[0]
  const drag = useRef<{ id: string; startX: number; startWidth: number } | null>(null)
  useEffect(() => { writeStored(COLUMN_PREFERENCES_KEY, JSON.stringify(preferences)) }, [preferences])
  useEffect(() => {
    if (!tableHost || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setTableSpace(entry.contentRect.width))
    observer.observe(tableHost)
    return () => observer.disconnect()
  }, [tableHost])
  function changeLayout(update: (current: ColumnLayout) => ColumnLayout) {
    setPreferences((current) => ({ ...current, [layoutKey]: update(current[layoutKey] ?? defaultLayout(layoutKey)) }))
  }
  function resizeColumn(column: Column, width: number) {
    changeLayout((current) => ({ ...current, widths: { ...current.widths, [column.id]: clampColumnWidth(column, width) } }))
  }
  function resetWidth(column: Column) {
    changeLayout((current) => {
      const widths = { ...current.widths }
      delete widths[column.id]
      return { ...current, widths }
    })
  }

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
        {!visibleColumns.some((column) => extra ? column.health === extra : column.sort === sort) && (
          <span className="text-xs">Sorted by {extra || (sort === 'name' ? 'Repo' : sort)} ({ascending ? 'ascending' : 'descending'})</span>
        )}
        <details className="basis-full rounded-xl border border-slate-300/70 px-3 dark:border-white/15">
          <summary className="min-h-11 cursor-pointer py-3 font-semibold">Columns ({visibleColumns.length}) · {phone ? 'Phone' : 'Desktop'}</summary>
          <p className="mb-2 text-xs">Choose visible columns. Drag a header edge or use the arrow keys on its resize handle. Changes are saved on this device.</p>
          <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-3 lg:grid-cols-4">
            {availableColumns(layoutKey).map((column) => (
              <label key={column.id} className="flex min-h-11 min-w-0 items-center gap-2 text-sm">
                <input type="checkbox" checked={layout.visible.includes(column.id)} disabled={column.id === 'repo'}
                  onChange={(event) => {
                    const checked = event.target.checked
                    changeLayout((current) => ({ ...current, visible: checked ? [...current.visible, column.id] : current.visible.filter((id) => id !== column.id) }))
                  }} />
                <span className="break-words">{column.label}</span>
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 pb-2">
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <span>Resize</span>
              <select className="min-h-11 max-w-36 rounded-lg border border-slate-400/50 bg-[var(--app-bg)] px-2" value={resizeSelection.id} onChange={(event) => setResizeTarget(event.target.value)} aria-label="Column to resize">
                {visibleColumns.map((column) => <option key={column.id} value={column.id}>{column.label}</option>)}
              </select>
            </label>
            <Button aria-label="Narrow selected column" onClick={() => resizeColumn(resizeSelection, resizeSelection.actualWidth - 16)}>−</Button>
            <Button aria-label="Widen selected column" onClick={() => resizeColumn(resizeSelection, resizeSelection.actualWidth + 16)}>+</Button>
            <Button onClick={() => changeLayout(() => defaultLayout(layoutKey))}>Reset columns</Button>
          </div>
        </details>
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
          Choose columns above or scroll the table for more. ✓ Present · × Missing · — Unknown. Live health measures file hygiene and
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
        <div ref={setTableHost} className="min-w-0 overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-white/[0.03]" data-testid="dashboard-table-scroll">
          <table className="dashboard-table border-collapse text-sm" style={{ width: visibleColumns.reduce((sum, column) => sum + column.actualWidth, 0) }}>
            <colgroup>
              {visibleColumns.map((column) => <col key={column.id} style={{ width: column.actualWidth }} />)}
            </colgroup>
            <thead>
              <tr className="text-left text-xs text-slate-600 dark:text-slate-400">
                {visibleColumns.map((column) => {
                  const sorted = column.health ? extra === column.health : !extra && !!column.sort && column.sort === sort
                  const sortable = !!column.sort || !!column.health
                  return (
                    <th key={column.id} scope="col" className="relative pl-2 pr-5 font-semibold" aria-sort={sorted ? (ascending ? 'ascending' : 'descending') : sortable ? 'none' : undefined}>
                      {sortable ? (
                        <button type="button" className="inline-flex min-h-11 max-w-full items-center gap-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                          onClick={() => {
                            if (column.sort) sortBy(column.sort)
                            else if (column.health) { setExtra(column.health); setAscending(extra === column.health ? !ascending : false) }
                          }}>
                          <span className="min-w-0 [overflow-wrap:anywhere]">{column.label}</span>
                          {sorted && <span aria-hidden="true" className="text-[10px]">{ascending ? '▲' : '▼'}</span>}
                        </button>
                      ) : <span className="inline-flex min-h-11 items-center">{column.label}</span>}
                      <span role="separator" tabIndex={0} aria-orientation="vertical" aria-label={`Resize ${column.label} column`} aria-valuemin={column.min} aria-valuemax={MAX_WIDTH} aria-valuenow={column.actualWidth}
                        className="dashboard-resize-handle"
                        onPointerDown={(event) => {
                          if (event.button !== 0) return
                          event.preventDefault()
                          event.currentTarget.setPointerCapture(event.pointerId)
                          drag.current = { id: column.id, startX: event.clientX, startWidth: column.actualWidth }
                        }}
                        onPointerMove={(event) => {
                          const active = drag.current
                          if (active?.id === column.id && event.currentTarget.hasPointerCapture(event.pointerId)) resizeColumn(column, active.startWidth + event.clientX - active.startX)
                        }}
                        onLostPointerCapture={() => { drag.current = null }}
                        onDoubleClick={() => resetWidth(column)}
                        onKeyDown={(event) => {
                          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                            event.preventDefault()
                            resizeColumn(column, column.actualWidth + (event.key === 'ArrowRight' ? 16 : -16))
                          } else if (event.key === 'Home') { event.preventDefault(); resetWidth(column) }
                        }} />
                    </th>
                  )
                })}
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
                    {visibleColumns.map((column) => {
                      switch (column.id) {
                        case 'repo':
                          return (
                            <td key={column.id} className="px-2 py-2">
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
                        )
                        case 'score': return <td key={column.id} className="px-2 py-2"><ScoreBar score={repo.score} /></td>
                        case 'fix': return <td key={column.id} className="px-2 py-2 text-slate-700 dark:text-slate-300">{fixFirst(repo)}</td>
                        case 'stars': return <td key={column.id} className="px-2 py-2 text-right tabular-nums">{repo.stars ?? 0}</td>
                        case 'updated': return <td key={column.id} className="px-2 py-2"><Muted>{relativeDate(repo.updatedAt)}</Muted></td>
                        default: {
                          const key = column.health!
                        const value = reports.get(repo.id)!.cells[key]
                        return (
                          <td className="px-2 py-2 text-center text-xs" key={column.id}>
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
                        }
                      }
                    })}
                  </tr>
                  {open === repo.id && (
                    <tr>
                      <td className="health-detail" colSpan={visibleColumns.length}>
                        <div className="sticky left-0 grid w-full max-w-[min(54rem,calc(100vw-3rem))] gap-4 p-3">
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
