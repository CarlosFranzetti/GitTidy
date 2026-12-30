import { it, expect } from 'vitest'
import { reportFor, readSnapshot } from './health'
import { normalizeGitHubRepo } from '../github/normalize'

const repo = normalizeGitHubRepo({
  id: 1, name: 'toy', full_name: 'owner/toy', language: 'TypeScript', updated_at: 'today',
  default_branch: 'main', private: true, description: null, homepage: null,
}, 25)
const scan = {
  words: 25, checkedAt: 'today', updatedAt: 'today', truncated: false,
  paths: ['README.md', 'src/App.test.tsx', '.github/workflows/test.yml', 'public/logo.png'],
}

it('distinguishes missing, partial, and stale file scans', () => {
  expect(reportFor(repo, scan).cells).toMatchObject({ Logo: 1, Health: 100, Favicon: 0 })
  const partial = reportFor(repo, { ...scan, truncated: true })
  expect(partial.cells.Health).toBeUndefined()
  expect(partial.cells.Favicon).toBeUndefined()
  expect(partial.cells.Logo).toEqual(1)
  expect(reportFor(repo, { ...scan, updatedAt: 'old' }).cells.Logo).toBeUndefined()
})

it('uses owner-qualified snapshots and preserves zero audit findings', () => {
  const map = readSnapshot({
    owner: 'OWNER', generated: 'today',
    repos: [{ name: 'Toy', overall: 83, audit: { total: 0 }, vercel: { prod: { state: 'READY' } } }],
  })
  expect(map.has('another/toy')).toBe(false)
  expect(map.get('owner/toy')?.cells).toMatchObject({ Overall: 83, npm: 0, Deploy: 'Vercel READY' })
})
