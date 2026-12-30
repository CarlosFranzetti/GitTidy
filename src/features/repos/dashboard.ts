import type { RepoRecord } from '../../types/repo'

export type DashboardFilter = 'all' | 'private' | 'needs-work' | 'no-live-link' | 'ready'
export type DashboardSort = 'score' | 'name' | 'updated' | 'stars'

/** Thresholds shared by the tiles and the filters, so a tile's count always matches its list. */
export const READY_SCORE = 70
export const NEEDS_WORK_SCORE = 50

export function matchesFilter(repo: RepoRecord, filter: DashboardFilter): boolean {
  switch (filter) {
    case 'private':
      return repo.private
    case 'needs-work':
      return repo.score < NEEDS_WORK_SCORE
    case 'no-live-link':
      return !repo.homepage.trim()
    case 'ready':
      return repo.score >= READY_SCORE
    default:
      return true
  }
}

export function summarize(repos: RepoRecord[]) {
  return {
    total: repos.length,
    private: repos.filter((repo) => repo.private).length,
    needsWork: repos.filter((repo) => matchesFilter(repo, 'needs-work')).length,
    noLiveLink: repos.filter((repo) => matchesFilter(repo, 'no-live-link')).length,
    ready: repos.filter((repo) => matchesFilter(repo, 'ready')).length,
  }
}

export function selectRepos(
  repos: RepoRecord[],
  options: { filter: DashboardFilter; query: string; sort: DashboardSort; ascending: boolean },
): RepoRecord[] {
  const needle = options.query.trim().toLowerCase()
  const shown = repos.filter(
    (repo) =>
      matchesFilter(repo, options.filter) &&
      (!needle ||
        repo.fullName.toLowerCase().includes(needle) ||
        repo.description.toLowerCase().includes(needle) ||
        repo.language.toLowerCase().includes(needle) ||
        repo.topics.some((topic) => topic.includes(needle))),
  )

  const direction = options.ascending ? 1 : -1
  const key = (repo: RepoRecord): number | string => {
    switch (options.sort) {
      case 'name':
        return repo.name.toLowerCase()
      case 'updated':
        return repo.updatedAt
      case 'stars':
        return repo.stars ?? 0
      default:
        return repo.score
    }
  }

  return [...shown].sort((a, b) => {
    const left = key(a)
    const right = key(b)
    if (left < right) return -direction
    if (left > right) return direction
    // Ties fall back to name so the order never jumps between renders.
    return a.name.localeCompare(b.name)
  })
}

/** The single most useful next step for a repo, from its scoring issues. */
export function fixFirst(repo: RepoRecord): string {
  if (repo.isArchived) return 'Archived'
  // Before a repo is opened its README is unknown, so a README issue would be a
  // guess: "No README" on a repo that has one is worse than saying nothing.
  const issues = repo.isReadmeChecked ? repo.issues : repo.issues.filter((issue) => issue.type !== 'readme')
  if (issues[0]) return issues[0].label
  return repo.isReadmeChecked ? 'Looks good' : 'Open to check the README'
}

export function relativeDate(iso: string, now = new Date()): string {
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return ''
  const days = Math.floor((now.getTime() - then.getTime()) / 86_400_000)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 30) return `${days} days ago`
  const months = Math.floor(days / 30)
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`
  const years = Math.floor(days / 365)
  return `${years} year${years === 1 ? '' : 's'} ago`
}
