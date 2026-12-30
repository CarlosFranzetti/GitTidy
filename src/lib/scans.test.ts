import { expect, it } from 'vitest'
import { remember, restore, checked } from './scans'
import { normalizeGitHubRepo } from '../features/github/normalize'
import { sourcePaths, redactSample } from '../features/github/client'

it('only restores current scans for the signed in account and rescales README scores', () => {
  const repo = normalizeGitHubRepo({
    id: 123,
    name: 'toy',
    full_name: 'a/toy',
    description: null,
    language: null,
    updated_at: 'now',
    homepage: null,
    private: true,
    default_branch: 'main',
  })
  const scan = { words: 201, paths: ['src/main.ts'], truncated: false, checkedAt: 'now', updatedAt: 'now' }
  expect(remember('alice', repo.id, scan)).toBe(true)
  expect(restore('alice', [repo])[123]).toEqual(scan)
  expect(restore('bob', [repo])).toEqual({})
  expect(restore('alice', [{ ...repo, updatedAt: 'later' }])).toEqual({})
  expect(checked(repo, scan).scoreBreakdown.readme).toBe(35)
})
it('limits the source sample and suppresses common secret lines', () => {
  const tree = ['src/App.tsx', 'node_modules/index.ts', 'server.py', 'main.go', '.env'].map((path) => ({
    path,
    type: 'blob',
  }))
  expect(sourcePaths(tree)).toEqual(['src/App.tsx', 'server.py'])
  expect(redactSample('apiKey = "example"\nrender()')).toBe('[redacted]\nrender()')
})
