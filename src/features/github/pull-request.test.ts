import { afterEach, describe, expect, it, vi } from 'vitest'
import { GitHubClientError } from './client'
import { assertSafeRepoPath, openTidyPullRequest, tidyBranchName } from './pull-request'

type Call = { method: string; path: string; body?: Record<string, unknown> }

function mockGitHub(overrides: Record<string, { status: number; json?: unknown }> = {}) {
  const calls: Call[] = []
  const replies: Record<string, unknown> = {
    'GET /repos/octo/demo/git/ref/heads/main': { object: { sha: 'parent-sha' } },
    'GET /repos/octo/demo/git/commits/parent-sha': { tree: { sha: 'tree-sha' } },
    'POST /repos/octo/demo/git/blobs': { sha: 'blob-sha' },
    'POST /repos/octo/demo/git/trees': { sha: 'new-tree-sha' },
    'POST /repos/octo/demo/git/commits': { sha: 'commit-sha' },
    'POST /repos/octo/demo/git/refs': { ref: 'refs/heads/gittidy/x' },
    'POST /repos/octo/demo/pulls': { html_url: 'https://github.com/octo/demo/pull/7', number: 7 },
  }

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? 'GET'
      const path = url.replace('https://api.github.com', '')
      const key = `${method} ${path}`
      calls.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : undefined })
      const override = overrides[key]
      if (override) return new Response(JSON.stringify(override.json ?? {}), { status: override.status })
      return new Response(JSON.stringify(replies[key]), { status: 200 })
    }),
  )

  return calls
}

const INPUT = {
  owner: 'octo',
  repo: 'demo',
  token: 'gho_test',
  baseBranch: 'main',
  branchName: 'gittidy/tidy-1',
  title: 'Tidy up',
  body: 'Body',
  commitMessage: 'Tidy up README and banner',
  files: [
    { path: 'README.md', content: '# Héllo' },
    { path: 'docs/banner.png', content: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) },
  ],
}

afterEach(() => vi.unstubAllGlobals())

describe('assertSafeRepoPath', () => {
  it.each(['README.md', 'docs/banner.png', './logo.png', '.github/FUNDING.yml'])('allows %s', (path) => {
    expect(() => assertSafeRepoPath(path)).not.toThrow()
  })

  it.each([
    '',
    '/etc/passwd',
    '../outside.md',
    'docs/../../x',
    '.git/config',
    '.github/workflows/ci.yml',
    '.GitHub/Workflows/deploy.yml',
    'a//b',
  ])('refuses %s', (path) => {
    expect(() => assertSafeRepoPath(path)).toThrow(GitHubClientError)
  })
})

describe('tidyBranchName', () => {
  it('is stable for a given time and safe as a ref', () => {
    expect(tidyBranchName(new Date('2026-12-13T10:30:05Z'))).toBe('gittidy/tidy-20261213-103005')
  })
})

describe('openTidyPullRequest', () => {
  it('puts every file in one commit on a new branch and opens one pull request', async () => {
    const calls = mockGitHub()
    const result = await openTidyPullRequest(INPUT)

    expect(result).toEqual({
      url: 'https://github.com/octo/demo/pull/7',
      number: 7,
      branch: 'gittidy/tidy-1',
    })
    expect(calls.filter((call) => call.path.endsWith('/git/commits') && call.method === 'POST')).toHaveLength(
      1,
    )
    expect(calls.filter((call) => call.path.endsWith('/pulls'))).toHaveLength(1)

    const tree = calls.find((call) => call.path.endsWith('/git/trees'))?.body
    expect(tree?.base_tree).toBe('tree-sha')
    expect((tree?.tree as Array<{ path: string }>).map((entry) => entry.path)).toEqual([
      'README.md',
      'docs/banner.png',
    ])
  })

  it('never writes to the base branch', async () => {
    const calls = mockGitHub()
    await openTidyPullRequest(INPUT)

    const writes = calls.filter((call) => call.method !== 'GET')
    expect(writes.some((call) => /\/git\/refs\/heads\/main|\/contents\//.test(call.path))).toBe(false)
    expect(calls.find((call) => call.path.endsWith('/git/refs'))?.body).toEqual({
      ref: 'refs/heads/gittidy/tidy-1',
      sha: 'commit-sha',
    })
    expect(calls.find((call) => call.path.endsWith('/pulls'))?.body).toMatchObject({
      head: 'gittidy/tidy-1',
      base: 'main',
    })
  })

  it('sends text as UTF-8 and binary files byte for byte', async () => {
    const calls = mockGitHub()
    await openTidyPullRequest(INPUT)

    const blobs = calls.filter((call) => call.path.endsWith('/git/blobs')).map((call) => call.body)
    expect(blobs[0]).toEqual({
      content: Buffer.from('# Héllo', 'utf8').toString('base64'),
      encoding: 'base64',
    })
    expect(blobs[1]).toEqual({
      content: Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64'),
      encoding: 'base64',
    })
  })

  it('refuses an unsafe path before touching the network', async () => {
    const calls = mockGitHub()
    await expect(
      openTidyPullRequest({ ...INPUT, files: [{ path: '.github/workflows/ci.yml', content: 'x' }] }),
    ).rejects.toThrow(/not a path GitTidy will write to/)
    expect(calls).toHaveLength(0)
  })

  it('refuses an empty change set', async () => {
    const calls = mockGitHub()
    await expect(openTidyPullRequest({ ...INPUT, files: [] })).rejects.toThrow(/no file changes/)
    expect(calls).toHaveLength(0)
  })

  it('stops at the first failure and opens no pull request', async () => {
    const calls = mockGitHub({ 'POST /repos/octo/demo/git/trees': { status: 422 } })
    await expect(openTidyPullRequest(INPUT)).rejects.toBeInstanceOf(GitHubClientError)
    expect(calls.some((call) => call.path.endsWith('/pulls'))).toBe(false)
    expect(calls.some((call) => call.path.endsWith('/git/refs'))).toBe(false)
  })
})

it('does not write if an organizer preview is stale', async () => {
  const calls = mockGitHub()
  await expect(openTidyPullRequest({ ...INPUT, organizer: { base: 'old', moves: [] } })).rejects.toThrow(
    'Branch changed',
  )
  expect(calls.every((c) => c.method === 'GET')).toBe(true)
})
it('commits the old path removal and new path together on a review branch', async () => {
  const calls = mockGitHub({
    'GET /repos/octo/demo/git/trees/tree-sha?recursive=1': {
      status: 200,
      json: { tree: [{ path: 'guide.md' }], truncated: false },
    },
  })
  await openTidyPullRequest({
    ...INPUT,
    files: [{ path: 'docs/guide.md', createOnly: true, content: 'guide' }],
    organizer: { base: 'parent-sha', moves: [{ path: 'guide.md', target: 'docs/guide.md' }] },
  })
  expect(calls.find((c) => c.path.endsWith('/git/trees'))?.body?.tree).toEqual([
    expect.objectContaining({ path: 'guide.md', sha: null }),
    expect.objectContaining({ path: 'docs/guide.md', sha: 'blob-sha' }),
  ])
})
