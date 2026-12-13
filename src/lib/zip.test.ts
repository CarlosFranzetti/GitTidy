import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { crc32, createZip, safeZipPath } from './zip'

const text = (value: string) => new TextEncoder().encode(value)

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(text('123456789'))).toBe(0xcbf43926)
  })

  it('is zero for empty input', () => {
    expect(crc32(new Uint8Array())).toBe(0)
  })
})

describe('safeZipPath', () => {
  it.each([
    ['../../etc/passwd', 'etc/passwd'],
    ['/abs/path.png', 'abs/path.png'],
    ['a\\b\\c.txt', 'a/b/c.txt'],
    ['./before/logo.png', 'before/logo.png'],
    ['', 'file'],
  ])('%s becomes %s', (input, expected) => {
    expect(safeZipPath(input)).toBe(expected)
  })
})

describe('createZip', () => {
  it('writes an archive a real unzip tool accepts and round-trips', () => {
    const zip = createZip(
      [
        { path: 'after/README.md', data: text('# Hello\n') },
        { path: 'before/README.md', data: text('old') },
        { path: 'after/logo.png', data: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 255]) },
      ],
      new Date(2026, 11, 13, 10, 30, 0),
    )
    const file = join(mkdtempSync(join(tmpdir(), 'tidypack-')), 'pack.zip')
    writeFileSync(file, zip)

    const script =
      'import sys,zipfile,json;z=zipfile.ZipFile(sys.argv[1]);' +
      'print(json.dumps({"bad":z.testzip(),"names":z.namelist(),"readme":z.read("after/README.md").decode(),"png":list(z.read("after/logo.png"))}))'
    const result = JSON.parse(execFileSync('python3', ['-c', script, file], { encoding: 'utf8' }))

    expect(result.bad).toBeNull()
    expect(result.names).toEqual(['after/README.md', 'before/README.md', 'after/logo.png'])
    expect(result.readme).toBe('# Hello\n')
    expect(result.png).toEqual([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 255])
  })

  it('renames duplicate paths instead of shadowing them', () => {
    const zip = createZip([
      { path: 'logo.png', data: text('a') },
      { path: 'logo.png', data: text('b') },
    ])
    const names = new TextDecoder().decode(zip)
    expect(names).toContain('logo.png')
    expect(names).toContain('logo-2.png')
  })

  it('produces a valid empty archive', () => {
    const zip = createZip([])
    expect(zip.length).toBe(22)
    expect(new DataView(zip.buffer).getUint32(0, true)).toBe(0x06054b50)
  })
})
