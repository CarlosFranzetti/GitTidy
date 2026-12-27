import { describe, expect, it } from 'vitest'
import { buildPullRequestBody, buildTidyPack, tidyPackFileName, type QueuedChange } from './pack'

const CHANGES: QueuedChange[] = [
  { kind: 'file', path: 'README.md', label: 'README', before: '# Old', after: '# New' },
  { kind: 'file', path: 'docs/banner.png', label: 'README banner', before: null, after: new Uint8Array([1, 2, 3]) },
  { kind: 'setting', field: 'description', label: 'Description', before: '', after: 'A tidy `demo`\nwith a newline' },
]

const decode = (data: Uint8Array) => new TextDecoder().decode(data)

describe('tidyPackFileName', () => {
  it('follows the REPOname-TidyPack.zip pattern', () => {
    expect(tidyPackFileName('rekordbox-explorer')).toBe('rekordbox-explorer-TidyPack.zip')
  })

  it('strips characters that are unsafe in a file name', () => {
    expect(tidyPackFileName('../we ird/na:me')).toBe('..-we-ird-na-me-TidyPack.zip')
    expect(tidyPackFileName('///')).toBe('repo-TidyPack.zip')
  })
})

describe('buildTidyPack', () => {
  const entries = buildTidyPack('octo/demo', CHANGES)
  const paths = entries.map((entry) => entry.path)

  it('keeps old and new files side by side at their repo paths', () => {
    expect(paths).toEqual(['CHANGES.md', 'info.md', 'before/README.md', 'after/README.md', 'after/docs/banner.png'])
    expect(decode(entries[2].data)).toBe('# Old')
    expect(decode(entries[3].data)).toBe('# New')
    expect([...entries[4].data]).toEqual([1, 2, 3])
  })

  it('has no before copy for a file that did not exist', () => {
    expect(paths).not.toContain('before/docs/banner.png')
  })

  it('dates the archive in info.md', () => {
    const pack = buildTidyPack('octo/demo', CHANGES, new Date('2026-12-28T10:00:00Z'))
    const info = decode(pack[1].data)
    expect(info).toContain('Repository: octo/demo')
    expect(info).toContain('Made: 2026-12-28')
    expect(info).toContain('Changes: 3')
  })

  it('records settings in the summary, since they are not files', () => {
    const summary = decode(entries[0].data)
    expect(summary).toContain('# TidyPack for octo/demo')
    expect(summary).toContain('## Description')
    expect(summary).toContain('Before: (not set)')
  })

  it('cannot be steered outside the archive by a hostile path', () => {
    const pack = buildTidyPack('octo/demo', [
      { kind: 'file', path: '../../evil.sh', label: 'x', before: null, after: 'x' },
    ])
    expect(pack[2].path).toBe('after/evil.sh')
  })
})

describe('buildPullRequestBody', () => {
  const body = buildPullRequestBody('octo/demo', CHANGES)

  it('lists files and settings separately', () => {
    expect(body).toContain('**README**: `README.md` updated')
    expect(body).toContain('**README banner**: `docs/banner.png` added')
    expect(body).toContain('**Description** (repo setting)')
  })

  it('says settings were applied directly, not through the pull request', () => {
    expect(body).toMatch(/settings, not files/)
  })

  it('flattens model-written text so it cannot break the markdown', () => {
    expect(body).toContain("`A tidy 'demo' with a newline`")
  })

  it('says so when there is nothing in a section', () => {
    const onlySetting = buildPullRequestBody('octo/demo', [CHANGES[2]])
    expect(onlySetting).toMatch(/## Files in this pull request\n_None\._/)
  })
})
