/**
 * Deterministic brand assets rendered as SVG.
 *
 * No image model is involved: the logo, social card, README banner and story
 * are drawn from the repo's name, description and a small style object, so the
 * same inputs always give the same picture and nothing costs a request.
 */

export type BrandTemplate = 'monogram' | 'record' | 'pixel'
export type AssetKind = 'logo' | 'social' | 'banner' | 'story'

export type BrandStyle = {
  template: BrandTemplate
  /** Always `#rrggbb`; anything else is rejected by `sanitizeBrandStyle`. */
  accent: string
  isDark: boolean
  glyph: string
  title: string
  tagline: string
}

export type BrandRepo = {
  name: string
  fullName: string
  description: string
  language: string
  topics: string[]
  homepage: string
}

export const ASSET_SIZES: Record<AssetKind, { width: number; height: number }> = {
  logo: { width: 512, height: 512 },
  social: { width: 1280, height: 640 },
  banner: { width: 1600, height: 400 },
  story: { width: 1080, height: 1920 },
}

export const ACCENTS = ['#7c3aed', '#2b3fd6', '#e2441c', '#0f9d76', '#d6248e', '#f2a900', '#16181d']
export const TEMPLATES: BrandTemplate[] = ['monogram', 'record', 'pixel']

const FONT = "system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
const HEX = /^#[0-9a-f]{6}$/i

export function monogram(name: string): string {
  const parts = name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)

  if (parts.length === 0) return '?'
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2)
  return letters.toUpperCase()
}

/** First sentence of the description when it is a sensible length, else a trimmed cut. */
export function toTagline(description: string): string {
  const clean = description.replace(/\s+/g, ' ').trim()
  if (!clean) return ''

  const first = clean.split(/(?<=[.!?])\s/)[0]
  if (first.length >= 24 && first.length <= 110) return first
  if (clean.length <= 110) return clean
  return `${clean.slice(0, 107).replace(/\s+\S*$/, '')}…`
}

const GAME = /\b(game|arcade|pixel|retro|8-?bit)\b/i
const MUSIC = /\b(dj|vinyl|music|audio|synth|drum|techno|rekordbox|discogs|juce|vst)\b/i

export function defaultBrandStyle(repo: BrandRepo): BrandStyle {
  const haystack = `${repo.name} ${repo.description} ${repo.topics.join(' ')}`
  const template: BrandTemplate = GAME.test(haystack)
    ? 'pixel'
    : MUSIC.test(haystack)
      ? 'record'
      : 'monogram'

  return {
    template,
    accent: ACCENTS[hash(repo.fullName) % (ACCENTS.length - 1)],
    isDark: true,
    glyph: monogram(repo.name),
    title: repo.name,
    tagline: toTagline(repo.description),
  }
}

/**
 * Merges a stored style over the defaults, dropping anything malformed. The
 * stored value comes from localStorage and its fields are interpolated into
 * SVG, so nothing is trusted on the way back in.
 */
export function sanitizeBrandStyle(stored: unknown, repo: BrandRepo): BrandStyle {
  const base = defaultBrandStyle(repo)
  if (!stored || typeof stored !== 'object') return base

  const value = stored as Record<string, unknown>
  const text = (input: unknown, fallback: string, max: number) =>
    typeof input === 'string' ? input.slice(0, max) : fallback

  return {
    template: TEMPLATES.includes(value.template as BrandTemplate)
      ? (value.template as BrandTemplate)
      : base.template,
    accent: typeof value.accent === 'string' && HEX.test(value.accent) ? value.accent : base.accent,
    isDark: typeof value.isDark === 'boolean' ? value.isDark : base.isDark,
    glyph: text(value.glyph, base.glyph, 3),
    title: text(value.title, base.title, 40),
    tagline: text(value.tagline, base.tagline, 160),
  }
}

export function hash(value: string): number {
  let result = 2166136261
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index)
    result = Math.imul(result, 16777619)
  }
  return result >>> 0
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/** Readable text colour for a given `#rrggbb` background. */
export function contrastOn(hex: string): string {
  const number = Number.parseInt(hex.slice(1), 16)
  const channels = [(number >> 16) & 255, (number >> 8) & 255, number & 255].map((channel) => {
    const unit = channel / 255
    return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
  })
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
  return luminance > 0.4 ? '#16181d' : '#ffffff'
}

/**
 * Greedy wrap by character count. SVG has no text layout, and measuring glyphs
 * needs a canvas, so width is estimated — which is why callers pass a
 * conservative `maxChars`.
 */
export function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  let index = 0

  for (; index < words.length; index += 1) {
    const next = current ? `${current} ${words[index]}` : words[index]
    if (next.length <= maxChars || !current) {
      current = next
      continue
    }
    lines.push(current)
    current = words[index]
    if (lines.length === maxLines) break
  }

  if (lines.length < maxLines) {
    if (current) lines.push(current)
    return lines
  }

  if (index < words.length) {
    const last = lines[maxLines - 1].slice(0, Math.max(1, maxChars - 1))
    lines[maxLines - 1] = `${last.replace(/[\s,.;:]+$/, '')}…`
  }
  return lines
}

/** Shrinks a font size until the estimated text width fits. */
function fitSize(text: string, maxWidth: number, size: number, ratio = 0.58): number {
  const needed = text.length * size * ratio
  return needed <= maxWidth ? size : Math.max(18, Math.floor(maxWidth / (text.length * ratio)))
}

function mark(repo: BrandRepo, style: BrandStyle, x: number, y: number, size: number): string {
  const accent = style.accent
  const ink = contrastOn(accent)
  const radius = size * 0.22
  const glyph = escapeXml(style.glyph)
  const clip = `clip-${Math.round(x)}-${Math.round(y)}-${Math.round(size)}`
  let inner: string

  if (style.template === 'record') {
    const centre = size / 2
    const rings = Array.from({ length: 7 }, (_, ring) => {
      const opacity = ring % 2 ? 0.1 : 0.22
      return `<circle cx="${centre}" cy="${centre}" r="${size * (0.46 - ring * 0.035)}" fill="none" stroke="#fff" stroke-opacity="${opacity}" stroke-width="${size * 0.008}"/>`
    }).join('')
    inner =
      `<rect width="${size}" height="${size}" fill="#16181d"/>${rings}` +
      `<circle cx="${centre}" cy="${centre}" r="${size * 0.21}" fill="${accent}"/>` +
      `<text x="${centre}" y="${centre}" font-family="${FONT}" font-weight="800" font-size="${fitSize(style.glyph, size * 0.3, size * 0.2, 0.7)}" fill="${ink}" text-anchor="middle" dominant-baseline="central">${glyph}</text>`
  } else if (style.template === 'pixel') {
    const cells = 7
    const pad = size * 0.16
    const cell = (size - pad * 2) / cells
    const seed = hash(repo.name)
    let squares = ''
    for (let row = 0; row < cells; row += 1) {
      for (let column = 0; column < Math.ceil(cells / 2); column += 1) {
        if (((hash(`${repo.name}:${column}:${row}`) ^ seed) & 3) >= 2) continue
        const top = pad + row * cell
        squares += `<rect x="${pad + column * cell}" y="${top}" width="${cell + 0.5}" height="${cell + 0.5}"/>`
        squares += `<rect x="${pad + (cells - 1 - column) * cell}" y="${top}" width="${cell + 0.5}" height="${cell + 0.5}"/>`
      }
    }
    inner = `<rect width="${size}" height="${size}" fill="${accent}"/><g fill="${ink}">${squares}</g>`
  } else {
    inner =
      `<rect width="${size}" height="${size}" fill="${accent}"/>` +
      `<circle cx="${size * 0.92}" cy="${size * 0.08}" r="${size * 0.42}" fill="#fff" fill-opacity="0.14"/>` +
      `<text x="${size / 2}" y="${size * 0.52}" font-family="${FONT}" font-weight="800" font-size="${fitSize(style.glyph, size * 0.72, size * 0.56, 0.7)}" fill="${ink}" text-anchor="middle" dominant-baseline="central">${glyph}</text>`
  }

  return (
    `<g transform="translate(${x} ${y})"><clipPath id="${clip}"><rect width="${size}" height="${size}" rx="${radius}"/></clipPath>` +
    `<g clip-path="url(#${clip})">${inner}</g></g>`
  )
}

function lines(
  text: string[],
  x: number,
  y: number,
  size: number,
  fill: string,
  lineHeight = 1.38,
): string {
  return text
    .map(
      (line, index) =>
        `<text x="${x}" y="${y + index * size * lineHeight}" font-family="${FONT}" font-size="${size}" fill="${fill}">${escapeXml(line)}</text>`,
    )
    .join('')
}

function displayUrl(repo: BrandRepo, preferSite: boolean): string {
  const site = repo.homepage.replace(/^https?:\/\//, '').replace(/\/$/, '')
  return preferSite && site ? site : `github.com/${repo.fullName}`
}

/** Renders one asset as a standalone SVG document. */
export function buildAssetSvg(kind: AssetKind, repo: BrandRepo, style: BrandStyle): string {
  const { width, height } = ASSET_SIZES[kind]
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`

  if (kind === 'logo') return `${open}${mark(repo, style, 0, 0, width)}</svg>`

  const background = style.isDark ? '#111318' : '#f6f6f2'
  const ink = style.isDark ? '#f2f3f5' : '#16181d'
  const muted = style.isDark ? '#a2a8b3' : '#5d636e'
  const accent = style.accent
  const title = escapeXml(style.title || repo.name)
  const rawTitle = style.title || repo.name
  let body = `<rect width="${width}" height="${height}" fill="${background}"/>`

  if (kind === 'social') {
    const pad = 72
    const size = fitSize(rawTitle, width - pad * 2, 96)
    const titleY = pad + 96 + size + 24
    body +=
      `<rect width="14" height="${height}" fill="${accent}"/>` +
      mark(repo, style, pad, pad, 96) +
      `<text x="${pad}" y="${titleY}" font-family="${FONT}" font-weight="800" font-size="${size}" fill="${ink}">${title}</text>` +
      lines(wrapText(style.tagline, 62, 4), pad, titleY + 56, 32, muted) +
      `<text x="${pad}" y="${height - pad + 6}" font-family="${MONO}" font-size="24" fill="${ink}">${escapeXml(displayUrl(repo, false))}</text>` +
      (repo.language
        ? `<text x="${width - pad}" y="${height - pad + 6}" font-family="${MONO}" font-size="24" fill="${muted}" text-anchor="end">${escapeXml(repo.language)}</text>`
        : '')
  } else if (kind === 'banner') {
    const pad = 64
    const markSize = height - pad * 2
    const textX = pad + markSize + 48
    const size = fitSize(rawTitle, width - textX - pad, 112)
    const baseline = height / 2 + size * 0.1
    body +=
      `<rect y="${height - 12}" width="${width}" height="12" fill="${accent}"/>` +
      mark(repo, style, pad, pad - 6, markSize) +
      `<text x="${textX}" y="${baseline}" font-family="${FONT}" font-weight="800" font-size="${size}" fill="${ink}">${title}</text>` +
      lines(wrapText(style.tagline, 72, 2), textX, baseline + 50, 30, muted)
  } else {
    // Instagram covers roughly the top 250px and bottom 340px with its own UI.
    const pad = 90
    const size = fitSize(rawTitle, width - pad * 2, 150)
    const titleY = 280 + 150 + size + 40
    const taglines = wrapText(style.tagline, 36, 4)
    const taglineBottom = titleY + 78 + taglines.length * 62
    const gapTop = taglineBottom + 20
    const gapBottom = height - 470
    const markSize = Math.min(width - 360, gapBottom - gapTop - 80)
    const url = displayUrl(repo, true)
    const urlSize = fitSize(url, width - pad * 2 - 88, 38, 0.62)
    const pillWidth = Math.min(width - pad * 2, url.length * urlSize * 0.62 + 88)
    body +=
      `<rect width="${width}" height="22" fill="${accent}"/>` +
      mark(repo, style, pad, 280, 150) +
      `<text x="${pad}" y="${titleY}" font-family="${FONT}" font-weight="800" font-size="${size}" fill="${ink}">${title}</text>` +
      lines(taglines, pad, titleY + 78, 46, muted, 1.35) +
      (markSize > 260
        ? `<g opacity="0.9">${mark(repo, style, (width - markSize) / 2, gapTop + (gapBottom - gapTop - markSize) / 2, markSize)}</g>`
        : '') +
      `<rect x="${pad}" y="${height - 430}" width="${pillWidth}" height="92" rx="46" fill="${accent}"/>` +
      `<text x="${pad + 44}" y="${height - 384}" font-family="${MONO}" font-size="${urlSize}" fill="${contrastOn(accent)}" dominant-baseline="central">${escapeXml(url)}</text>`
  }

  return `${open}${body}</svg>`
}

export function assetFileName(kind: AssetKind, repo: BrandRepo): string {
  const slug = repo.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'repo'
  const suffix: Record<AssetKind, string> = {
    logo: 'logo',
    social: 'social-preview',
    banner: 'readme-banner',
    story: 'instagram-story',
  }
  return `${slug}-${suffix[kind]}.png`
}
