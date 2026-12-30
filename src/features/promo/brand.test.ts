import { describe, expect, it } from 'vitest'
import {
  ASSET_SIZES,
  assetFileName,
  buildAssetSvg,
  contrastOn,
  defaultBrandStyle,
  monogram,
  sanitizeBrandStyle,
  toTagline,
  wrapText,
  type AssetKind,
  type BrandRepo,
} from './brand'

const REPO: BrandRepo = {
  name: 'rekordbox-explorer',
  fullName: 'octocat/rekordbox-explorer',
  description: 'A web-based viewer for Rekordbox USBs directly in your browser. No install.',
  language: 'TypeScript',
  topics: ['dj-tools'],
  homepage: 'https://rekordbox-explorer.vercel.app/',
}

describe('bloom', () => {
  it.each([
    ['rekordbox-explorer', 'RE'],
    ['GitTidy', 'GT'],
    ['steps2bar', 'ST'],
    ['LoS.9x9', 'LS'],
    ['x', 'X'],
    ['---', '?'],
  ])('%s becomes %s', (name, expected) => {
    expect(monogram(name)).toBe(expected)
  })
})

describe('toTagline', () => {
  it('uses the first sentence when it is a sensible length', () => {
    expect(toTagline(REPO.description)).toBe(
      'A web-based viewer for Rekordbox USBs directly in your browser.',
    )
  })

  it('trims long text on a word boundary', () => {
    const result = toTagline('word '.repeat(60))
    expect(result.length).toBeLessThanOrEqual(110)
    expect(result.endsWith('…')).toBe(true)
  })

  it('returns an empty string for an empty description', () => {
    expect(toTagline('   ')).toBe('')
  })
})

describe('wrapText', () => {
  it('wraps within the limit', () => {
    const lines = wrapText('one two three four five six', 9, 5)
    expect(lines).toEqual(['one two', 'three', 'four five', 'six'])
  })

  it('marks truncation with an ellipsis', () => {
    const lines = wrapText('one two three four five six', 9, 2)
    expect(lines).toHaveLength(2)
    expect(lines[1].endsWith('…')).toBe(true)
  })

  it('returns nothing for empty text', () => {
    expect(wrapText('', 10, 3)).toEqual([])
  })
})

describe('defaultBrandStyle', () => {
  it('is deterministic', () => {
    expect(defaultBrandStyle(REPO)).toEqual(defaultBrandStyle(REPO))
  })

  it('picks a template from what the repo is about', () => {
    expect(defaultBrandStyle(REPO).template).toBe('wave')
    expect(
      defaultBrandStyle({ ...REPO, name: 'tadpole', description: 'An arcade game', topics: [] }).template,
    ).toBe('peak')
    expect(
      defaultBrandStyle({ ...REPO, name: 'notes', description: 'A notes app', topics: [] }).template,
    ).toBe('bloom')
  })
})

describe('sanitizeBrandStyle', () => {
  it('falls back to defaults for junk', () => {
    expect(sanitizeBrandStyle(null, REPO)).toEqual(defaultBrandStyle(REPO))
    expect(sanitizeBrandStyle('nope', REPO)).toEqual(defaultBrandStyle(REPO))
  })

  it('rejects a colour that is not #rrggbb', () => {
    const style = sanitizeBrandStyle({ accent: 'red" onload="alert(1)' }, REPO)
    expect(style.accent).toBe(defaultBrandStyle(REPO).accent)
  })

  it('keeps valid fields and caps lengths', () => {
    const style = sanitizeBrandStyle(
      { template: 'peak', accent: '#112233', isDark: false, glyph: 'ABCDEF', title: 'T'.repeat(99) },
      REPO,
    )
    expect(style).toMatchObject({ template: 'peak', accent: '#112233', isDark: false, glyph: 'ABC' })
    expect(style.title).toHaveLength(40)
  })
})

describe('contrastOn', () => {
  it('returns dark text on light colours and light text on dark ones', () => {
    expect(contrastOn('#f2a900')).toBe('#16181d')
    expect(contrastOn('#16181d')).toBe('#ffffff')
  })
})

describe('buildAssetSvg', () => {
  const kinds = Object.keys(ASSET_SIZES) as AssetKind[]

  it.each(kinds)('renders a well-formed %s at its documented size', (kind) => {
    const svg = buildAssetSvg(kind, REPO, defaultBrandStyle(REPO))
    const document = new DOMParser().parseFromString(svg, 'image/svg+xml')

    expect(document.querySelector('parsererror')).toBeNull()
    expect(document.documentElement.getAttribute('width')).toBe(String(ASSET_SIZES[kind].width))
    expect(document.documentElement.getAttribute('height')).toBe(String(ASSET_SIZES[kind].height))
  })

  it.each(['bloom', 'wave', 'peak'] as const)('renders the %s logo', (template) => {
    const svg = buildAssetSvg('logo', REPO, { ...defaultBrandStyle(REPO), template })
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).toBeNull()
  })

  it('escapes user text so it cannot inject markup', () => {
    const style = {
      ...defaultBrandStyle(REPO),
      title: '<script>alert(1)</script>',
      tagline: '"quoted" & <b>bold</b>',
      glyph: '<&>',
    }

    for (const kind of kinds) {
      const svg = buildAssetSvg(kind, REPO, style)
      const document = new DOMParser().parseFromString(svg, 'image/svg+xml')
      expect(document.querySelector('parsererror')).toBeNull()
      expect(document.querySelector('script')).toBeNull()
      expect(document.querySelector('b')).toBeNull()
    }
  })

  it('shows the repo address on the social card and the site on the story', () => {
    const style = defaultBrandStyle(REPO)
    expect(buildAssetSvg('social', REPO, style)).toContain('github.com/octocat/rekordbox-explorer')
    expect(buildAssetSvg('story', REPO, style)).toContain('rekordbox-explorer.vercel.app')
    expect(buildAssetSvg('story', { ...REPO, homepage: '' }, style)).toContain(
      'github.com/octocat/rekordbox-explorer',
    )
  })
})

describe('assetFileName', () => {
  it('builds a safe file name', () => {
    expect(assetFileName('social', REPO)).toBe('rekordbox-explorer-social-preview.png')
    expect(assetFileName('logo', { ...REPO, name: 'LoS.9x9' })).toBe('los-9x9-logo.png')
  })
})

describe('illustrated collection', () => {
  it('embeds the same artwork for all six destinations and rejects external URLs', () => {
    const style = defaultBrandStyle(REPO)
    const image = 'data:image/webp;base64,TXk='
    for (const kind of Object.keys(ASSET_SIZES) as AssetKind[]) {
      expect(buildAssetSvg(kind, REPO, style, image)).toContain(image)
      expect(buildAssetSvg(kind, REPO, style, 'https://unknown.example')).not.toContain('unknown.example')
    }
  })
  it('limits motion to explicitly animated stories', () => {
    const style = defaultBrandStyle(REPO)
    expect(buildAssetSvg('story', REPO, style)).not.toContain('animateTransform')
    expect(buildAssetSvg('story', REPO, style, '', true)).toContain('animateTransform')
    expect(buildAssetSvg('social', REPO, style, '', true)).not.toContain('animateTransform')
  })
})
