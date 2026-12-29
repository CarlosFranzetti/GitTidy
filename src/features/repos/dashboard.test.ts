import { describe, expect, it } from 'vitest'
import type { RepoRecord } from '../../types/repo'
import { fixFirst, relativeDate, selectRepos, summarize } from './dashboard'

function repo(overrides: Partial<RepoRecord>): RepoRecord {
  return {
    id: 1,
    name: 'demo',
    fullName: 'octo/demo',
    description: '',
    private: false,
    language: 'TypeScript',
    updatedAt: '2026-12-01T00:00:00Z',
    homepage: '',
    topics: [],
    defaultBranch: 'main',
    readmeWordCount: 0,
    score: 40,
    scoreBreakdown: { readme: 0, description: 0, homepage: 0, topics: 0 },
    checklist: { hasReadme: false, hasDetailedReadme: false, hasDescription: false, hasHomepage: false, hasTopics: false },
    issues: [],
    ...overrides,
  }
}

const REPOS = [
  repo({ id: 1, name: 'alpha', fullName: 'octo/alpha', score: 90, homepage: 'https://a.example', stars: 3 }),
  repo({ id: 2, name: 'beta', fullName: 'octo/beta', score: 20, private: true, description: 'Vinyl tool' }),
  repo({ id: 3, name: 'gamma', fullName: 'octo/gamma', score: 60, topics: ['dj-tools'], stars: 31 }),
]

describe('summarize', () => {
  it('counts each tile the same way its filter does', () => {
    expect(summarize(REPOS)).toEqual({ total: 3, private: 1, needsWork: 1, noLiveLink: 2, ready: 1 })
  })
})

describe('selectRepos', () => {
  const base = { filter: 'all' as const, query: '', sort: 'score' as const, ascending: true }

  it('sorts by score, lowest first by default', () => {
    expect(selectRepos(REPOS, base).map((r) => r.name)).toEqual(['beta', 'gamma', 'alpha'])
  })

  it('sorts by stars descending', () => {
    expect(selectRepos(REPOS, { ...base, sort: 'stars', ascending: false }).map((r) => r.name)).toEqual([
      'gamma',
      'alpha',
      'beta',
    ])
  })

  it('filters by kind and by text in name, description or topics', () => {
    expect(selectRepos(REPOS, { ...base, filter: 'private' }).map((r) => r.name)).toEqual(['beta'])
    expect(selectRepos(REPOS, { ...base, query: 'vinyl' }).map((r) => r.name)).toEqual(['beta'])
    expect(selectRepos(REPOS, { ...base, query: 'dj-tools' }).map((r) => r.name)).toEqual(['gamma'])
  })

  it('does not reorder the input array', () => {
    const before = REPOS.map((r) => r.name)
    selectRepos(REPOS, base)
    expect(REPOS.map((r) => r.name)).toEqual(before)
  })
})

describe('fixFirst', () => {
  const noReadme = { type: 'readme' as const, label: 'No README', detail: '' }
  const noTopics = { type: 'topics' as const, label: 'Add topics', detail: '' }

  it('names the first scoring issue once the README has been checked', () => {
    expect(fixFirst(repo({ isReadmeChecked: true, issues: [noReadme, noTopics] }))).toBe('No README')
    expect(fixFirst(repo({ isReadmeChecked: true }))).toBe('Looks good')
  })

  it('never claims a README is missing before it has been read', () => {
    expect(fixFirst(repo({ issues: [noReadme, noTopics] }))).toBe('Add topics')
    expect(fixFirst(repo({ issues: [noReadme] }))).toBe('Open to check the README')
  })

  it('says archived repos are archived', () => {
    expect(fixFirst(repo({ isArchived: true, issues: [noTopics] }))).toBe('Archived')
  })
})

describe('relativeDate', () => {
  const now = new Date('2026-12-27T12:00:00Z')
  it.each([
    ['2026-12-27T08:00:00Z', 'today'],
    ['2026-12-26T08:00:00Z', 'yesterday'],
    ['2026-12-17T12:00:00Z', '10 days ago'],
    ['2026-10-27T12:00:00Z', '2 months ago'],
    ['2024-12-01T12:00:00Z', '2 years ago'],
    ['not a date', ''],
  ])('%s is %s', (iso, expected) => {
    expect(relativeDate(iso, now)).toBe(expected)
  })
})
