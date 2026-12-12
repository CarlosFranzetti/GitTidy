import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { HttpError } from './http.js'

/**
 * Helpers for /api/preview, which fetches a user-supplied URL server-side.
 *
 * That is a textbook SSRF surface, so the URL is restricted to public https
 * hosts, every redirect hop is re-validated, and the resolved addresses are
 * checked so a public name cannot point at an internal one.
 */

const MAX_HTML_BYTES = 300_000
const MAX_REDIRECTS = 3
const FETCH_TIMEOUT_MS = 8_000

export type LinkPreview = {
  url: string
  title: string
  description: string
  image: string
  icon: string
}

export function isPrivateAddress(address: string): boolean {
  const version = isIP(address)

  if (version === 4) {
    const [a, b] = address.split('.').map(Number)
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    )
  }

  if (version === 6) {
    const lower = address.toLowerCase()
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1]
    if (mapped) return isPrivateAddress(mapped)
    return (
      lower === '::' ||
      lower === '::1' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb') ||
      lower.startsWith('ff') ||
      lower.startsWith('::ffff:')
    )
  }

  return true
}

/** Parses and validates the shape of the URL without touching the network. */
export function parsePublicHttpsUrl(input: unknown): URL {
  if (typeof input !== 'string' || input.length > 2000) {
    throw new HttpError('Give a link to check.', 400)
  }

  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    throw new HttpError('That is not a valid link.', 400)
  }

  const host = url.hostname.toLowerCase()

  if (url.protocol !== 'https:') {
    throw new HttpError('Only https links can be checked.', 400)
  }
  if (url.port && url.port !== '443') {
    throw new HttpError('Links with a custom port cannot be checked.', 400)
  }
  if (url.username || url.password) {
    throw new HttpError('Links with credentials cannot be checked.', 400)
  }
  if (
    isIP(host.replace(/^\[|\]$/g, '')) !== 0 ||
    !host.includes('.') ||
    host === 'localhost' ||
    /\.(localhost|local|internal|lan|home|corp|test|invalid)$/.test(host)
  ) {
    throw new HttpError('That host cannot be checked.', 400)
  }

  return url
}

async function assertResolvesPublicly(host: string) {
  let addresses: Array<{ address: string }>
  try {
    addresses = await lookup(host, { all: true })
  } catch {
    throw new HttpError('That site could not be found.', 502)
  }

  if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new HttpError('That host cannot be checked.', 400)
  }
}

function attribute(tag: string, name: string): string {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))
  // An unquoted match can start with a quote when the tag was cut short by a
  // `>` inside the value (an inline SVG data URL does this).
  const bare = (match?.[3] ?? '').replace(/^["']/, '')
  return decodeEntities((match?.[1] ?? match?.[2] ?? bare).trim())
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
}

/** Only https URLs are returned: the browser loads them, and the CSP allows nothing else. */
function absolute(value: string, base: string): string {
  if (!value) return ''
  try {
    const url = new URL(value, base)
    return url.protocol === 'https:' ? url.toString() : ''
  } catch {
    return ''
  }
}

/** Pulls the fields a chat app reads when it unfurls a link. */
export function extractPreview(html: string, baseUrl: string): LinkPreview {
  const head = html.slice(0, MAX_HTML_BYTES)
  const metas = head.match(/<meta\b[^>]*>/gi) ?? []
  const links = head.match(/<link\b[^>]*>/gi) ?? []

  const meta = (...keys: string[]) => {
    for (const key of keys) {
      for (const tag of metas) {
        const name = (attribute(tag, 'property') || attribute(tag, 'name')).toLowerCase()
        const content = attribute(tag, 'content')
        if (name === key && content) return content
      }
    }
    return ''
  }

  let icon = ''
  for (const tag of links) {
    const rel = attribute(tag, 'rel').toLowerCase()
    if (!rel.split(/\s+/).some((token) => token === 'icon' || token === 'apple-touch-icon')) continue
    const href = attribute(tag, 'href')
    if (!href || href.startsWith('data:')) continue
    icon = absolute(href, baseUrl)
    if (rel.includes('apple-touch-icon')) break
  }

  const title = head.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? ''

  return {
    url: baseUrl,
    title: (meta('og:title', 'twitter:title') || decodeEntities(title.trim())).slice(0, 300),
    description: meta('og:description', 'twitter:description', 'description').slice(0, 500),
    image: absolute(
      meta('og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src'),
      baseUrl,
    ),
    icon,
  }
}

async function readCapped(response: Response): Promise<string> {
  const reader = response.body?.getReader()
  if (!reader) return ''

  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0

  while (bytes < MAX_HTML_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    bytes += value.byteLength
    text += decoder.decode(value, { stream: true })
  }

  await reader.cancel().catch(() => undefined)
  return text
}

export async function fetchLinkPreview(input: unknown): Promise<LinkPreview> {
  let url = parsePublicHttpsUrl(input)
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS)

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertResolvesPublicly(url.hostname)

    let response: Response
    try {
      response = await fetch(url, {
        redirect: 'manual',
        signal,
        headers: { Accept: 'text/html', 'User-Agent': 'GitTidy-LinkPreview/1.0' },
      })
    } catch {
      throw new HttpError('That site did not answer.', 502)
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) throw new HttpError('That site redirected nowhere.', 502)
      url = parsePublicHttpsUrl(new URL(location, url).toString())
      continue
    }

    if (!response.ok) {
      throw new HttpError(`That link answered with an error (${response.status}).`, 502)
    }

    if (!(response.headers.get('content-type') ?? '').includes('html')) {
      throw new HttpError('That link is not a web page.', 502)
    }

    return extractPreview(await readCapped(response), url.toString())
  }

  throw new HttpError('That link redirects too many times.', 502)
}
