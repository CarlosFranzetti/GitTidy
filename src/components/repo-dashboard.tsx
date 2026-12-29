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
  { filter: 'all', label: 'repos, public and private', count: (s) => s.total, accent: 'border-t-violet-500', number: '' },
  { filter: 'needs-work', label: `score under ${NEEDS_WORK_SCORE}`, count: (s) => s.needsWork, accent: 'border-t-rose-400', number: 'text-rose-600 dark:text-rose-300' },
  { filter: 'no-live-link', label: 'no live link', count: (s) => s.noLiveLink, accent: 'border-t-amber-400', number: 'text-amber-700 dark:text-amber-300' },
  { filter: 'ready', label: `score ${READY_SCORE} or more`, count: (s) => s.ready, accent: 'border-t-teal-400', number: 'text-teal-700 dark:text-teal-300' },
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
export function RepoDashboard({ repos, activeRepoId, isLoading, onSelect, onRefresh }: Props) {
  const [filter, setFilter] = useState<DashboardFilter>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<DashboardSort>('score')
  const [ascending, setAscending] = useState(true)

  const summary = useMemo(() => summarize(repos), [repos])
  const shown = useMemo(
    () => selectRepos(repos, { filter, query, sort, ascending }),
    [repos, filter, query, sort, ascending],
  )

  function sortBy(next: DashboardSort) {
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
    <div className="flex flex-col gap-4">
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
        <Button onClick={onRefresh} disabled={isLoading} aria-label="Rescan repositories">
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
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-600 dark:text-slate-400">
                {COLUMNS.map((column) => (
                  <th
                    key={column.label}
                    scope="col"
                    className={`px-3 font-semibold ${column.className ?? ''}`}
                    aria-sort={
                      column.sort && column.sort === sort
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
                          {column.sort === sort ? (ascending ? '▲' : '▼') : ''}
                        </span>
                      </button>
                    ) : (
                      <span className="inline-flex min-h-11 items-center">{column.label}</span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((repo) => (
                <tr
                  key={repo.id}
                  className={`border-t border-slate-200 align-middle dark:border-white/[0.06] ${
                    repo.id === activeRepoId ? 'bg-violet-50 dark:bg-violet-500/10' : ''
                  }`}
                >
                  <td className="px-3 py-2">
                    <button
                      type="button"
                      onClick={() => onSelect(repo)}
                      className="flex min-h-11 w-full flex-col items-start justify-center rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                      <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                        {repo.name}
                        {repo.private ? <Tag tone="violet">Private</Tag> : null}
                        {repo.isArchived ? <Tag>Archived</Tag> : null}
                        {repo.isFork ? <Tag>Fork</Tag> : null}
                      </span>
                      <span className="line-clamp-1 max-w-[22rem] text-xs">
                        <Muted>{repo.description || 'No description'}</Muted>
                      </span>
                    </button>
                  </td>
                  <td className="px-3 py-2">
                    <ScoreBar score={repo.score} />
                  </td>
                  <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{fixFirst(repo)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{repo.stars ?? 0}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <Muted>{relativeDate(repo.updatedAt)}</Muted>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs">
        <Muted>
          Scores on this screen count the README only once you open a repo, so most start lower
          than they end.
        </Muted>
      </p>
    </div>
  )
}

function ScoreBar({ score }: { score: number }) {
  const color =
    score >= READY_SCORE ? 'bg-teal-500 dark:bg-teal-400' : score >= NEEDS_WORK_SCORE ? 'bg-amber-500 dark:bg-amber-400' : 'bg-rose-500 dark:bg-rose-400'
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
