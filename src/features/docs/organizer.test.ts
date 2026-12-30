import { expect, it, vi, afterEach } from 'vitest'
import { inventory, prepare, rewrite, archivePlan, snapshot } from './organizer'
const file = (path: string, sha = path) => ({ path, sha, mode: '100644', type: 'blob', size: 1 })
const moves = [
  { path: 'guide.md', target: 'docs/guide.md' },
  { path: 'demo.png', target: 'docs/images/demo.png' },
]
afterEach(() => vi.unstubAllGlobals())
it('groups identical assets without suggesting protected or conflicting paths', () => {
  const items = inventory([
    file('demo.png', 'same'),
    file('public/logo.png', 'same'),
    file('guide.md'),
    file('Docs/GUIDE.md'),
    { ...file('notes.md'), mode: '120000' },
  ])
  expect(items.moves).toEqual([moves[1]])
  expect(items.duplicates).toEqual([['demo.png', 'public/logo.png']])
  expect(inventory([file('demo.png'), { ...file('docs'), mode: '120000' }]).moves).toEqual([])
})
it('repairs local links and definitions, preserving examples, fragments and remote URLs', () => {
  const text =
    '[guide](guide.md#top) [guide.md](guide.md "Title") \n\n[demo]: ./demo.png\n\n`[x](guide.md)`\n\n[x](https://example.org/guide.md)'
  expect(rewrite('README.md', text, moves).after).toEqual(
    text
      .replace('(guide.md#', '(docs/guide.md#')
      .replace('(guide.md "', '(docs/guide.md "')
      .replace('./demo.png', 'docs/images/demo.png'),
  )
  expect(rewrite('guide.md', '![Demo](demo.png) [home](README.md)', moves).after).toBe(
    '![Demo](images/demo.png) [home](../README.md)',
  )
  expect(rewrite('docs/start.md', '[read](../guide.md)', moves).after).toBe('[read](guide.md)')
})
it('preserves exact bytes in both ZIP paths and records inverse operations', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(new Uint8Array([255]))),
  )
  const plan = await prepare({ base: 'rev', entries: [file('demo.png')] }, ['demo.png'], 'octo/demo', 'token')
  const zip = new TextDecoder().decode(archivePlan(plan))
  expect(plan.changes[0].after).toEqual(plan.changes[0].before)
  for (const name of ['before/demo.png', 'after/docs/images/demo.png', 'inverse', 'RESTORE.txt'])
    expect(zip).toContain(name)
})
it('rejects incomplete trees', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ object: { sha: 'rev' }, tree: { sha: 'tree' }, truncated: true })),
  )
  await expect(snapshot('octo/demo', 'main', 'token')).rejects.toThrow('complete')
})
