import { fromMarkdown } from 'mdast-util-from-markdown'
import { visit } from 'unist-util-visit'
import { suggestMoves } from './drafts'
import { createZip, type ZipEntry } from '../../lib/zip'
import { assertSafeRepoPath } from '../github/pull-request'

export type Entry = { path: string; mode: string; sha: string; size: number; type: string }
export type Move = { path: string; target: string }
export type Snapshot = { base: string; entries: Entry[] }
const utf8 = new TextEncoder()
const safe = (path: string) =>
  /^[\w./-]+$/.test(path) &&
  path.length <= 280 &&
  !path.split('/').some((p) => !p || p === '.' || p === '..' || p.toLowerCase() === '.git') &&
  !/^\.github\/workflows\//i.test(path)
const asset = /\.(png|webp|gif|jpe?g|avif|svg|ico|mp3|wav|ogg|m4a|flac|woff2?|ttf|otf|webm|mp4|mov)$/i
export function inventory(entries: Entry[]) {
  const files = entries.filter((e) => e.type === 'blob' && e.mode === '100644')
  const assets = files.filter((e) => asset.test(e.path))
  const groups = new Map<string, string[]>()
  for (const e of assets) groups.set(e.sha, [...(groups.get(e.sha) ?? []), e.path])
  const known = new Map(entries.map((e) => [e.path.toLowerCase(), e]))
  const guides = suggestMoves(files.map((e) => e.path))
  const images = assets.filter((e) =>
    /^(demo|screen(?:shot)?|example|preview|walkthrough|tutorial)[\w.-]*\.(png|gif|jpe?g|webp)$/i.test(
      e.path,
    ),
  )
  const moves = [...guides, ...images.map(({ path }) => ({ path, target: 'docs/images/' + path }))]
    .filter(({ path, target }) => {
      const parents = target.split('/').slice(0, -1)
      return (
        safe(path) &&
        safe(target) &&
        !known.has(target.toLowerCase()) &&
        parents.every((_, i) => {
          const parent = parents.slice(0, i + 1).join('/')
          const found = known.get(parent)
          return !found || (found.type === 'tree' && found.path === parent)
        }) &&
        files.filter((f) => f.path.toLowerCase() === path.toLowerCase()).length === 1
      )
    })
    .sort((a, b) => a.path.localeCompare(b.path))
  return { assets, duplicates: [...groups.values()].filter((group) => group.length > 1), moves }
}
export async function snapshot(fullName: string, branch: string, token: string): Promise<Snapshot> {
  const get = async (path: string) => {
    const response = await fetch('https://api.github.com/repos/' + fullName + path, {
      headers: { Authorization: 'Bearer ' + token },
      cache: 'no-store',
    })
    if (!response.ok) throw Error('GitHub could not read the revision (' + response.status + ').')
    return response.json()
  }
  const base = (await get('/git/ref/heads/' + encodeURIComponent(branch))).object.sha
  const commit = await get('/git/commits/' + base)
  const data = await get('/git/trees/' + commit.tree.sha + '?recursive=1')
  if (data.truncated || !Array.isArray(data.tree)) throw Error('A complete file tree is required for moves.')
  return { entries: data.tree, base }
}

export function rewrite(path: string, source: string, moves: Move[]) {
  const targets = new Map(moves.map((m) => [m.path, m.target]))
  const destination = targets.get(path) ?? path
  const edits: { start: number; old: string; next: string; line: number }[] = []
  visit(fromMarkdown(source), (node) => {
    if (node.type !== 'link' && node.type !== 'image' && node.type !== 'definition') return
    const url = node.url
    if (!url || /^(?:[a-z][\w+.-]*:|\/\/|#|\?)/i.test(url)) return
    const local = url.split(/[?#]/)[0]
    const root = local.startsWith('/')
    const segments = root ? [] : path.split('/').slice(0, -1)
    for (const part of local.split('/')) {
      if (!part || part === '.') continue
      if (part === '..') {
        if (!segments.length) throw Error('Relative link leaves repository in ' + path)
        segments.pop()
      } else segments.push(decodeURIComponent(part))
    }
    const key = segments.join('/')
    if (!targets.has(key) && (destination === path || root)) return
    const dest = (targets.get(key) ?? key).split('/')
    const from = root ? [] : destination.split('/').slice(0, -1)
    while (from.length && from[0] === dest[0]) {
      from.shift()
      dest.shift()
    }
    const next =
      (root ? '/' : '') +
      ('../'.repeat(from.length) +
        dest.map((s) => encodeURIComponent(s).replaceAll('(', '%28').replaceAll(')', '%29')).join('/') ||
        '.') +
      (local.endsWith('/') ? '/' : '') +
      url.slice(local.length)
    if (next === url) return
    const start = node.position!.start.offset!
    const raw = source.slice(start, node.position!.end.offset)
    const offset =
      node.type === 'definition'
        ? raw.indexOf(']:') + 2
        : (node.type === 'link' ? (node.children.at(-1)?.position?.end.offset ?? start) : start) - start
    const match = raw.slice(offset).match(node.type === 'definition' ? /^\s*<?/ : /\]\(\s*<?/)
    if (!match) throw Error('Review complex Markdown link in ' + path)
    const at = start + offset + match.index! + match[0].length
    if (!source.startsWith(url, at)) throw Error('Review escaped Markdown link in ' + path)
    edits.push({ start: at, old: url, next, line: node.position!.start.line })
  })
  let after = source
  for (const edit of edits.slice().sort((a, b) => b.start - a.start))
    after = after.slice(0, edit.start) + edit.next + after.slice(edit.start + edit.old.length)
  return { after, edits }
}

export async function prepare(snapshot: Snapshot, selected: string[], fullName: string, token: string) {
  const moves = inventory(snapshot.entries).moves.filter((m) => selected.includes(m.path))
  if (!moves.length || moves.length !== selected.length)
    throw Error('Refresh the inventory and select eligible files.')
  const docs = snapshot.entries.filter((e) => e.type === 'blob' && /\.md$/i.test(e.path))
  const inputs = [
    ...docs,
    ...snapshot.entries.filter((e) => selected.includes(e.path) && !/\.md$/i.test(e.path)),
  ]
  if (
    inputs.length > 100 ||
    inputs.some((e) => e.mode !== '100644' || e.size > 5000000) ||
    inputs.reduce((n, e) => n + e.size, 0) > 16000000
  )
    throw Error(
      'Move preview supports up to 100 regular files, 5 MB each and 16 MB total, including Markdown.',
    )
  const changes = []
  for (const entry of inputs) {
    const r = await fetch('https://api.github.com/repos/' + fullName + '/git/blobs/' + entry.sha, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw+json' },
      cache: 'no-store',
    })
    if (!r.ok) throw Error('Could not read ' + entry.path)
    const bytes = new Uint8Array(await r.arrayBuffer())
    if (
      bytes.length !== entry.size ||
      new TextDecoder().decode(bytes.slice(0, 100)).startsWith('version https://git-lfs.github.com/spec/')
    )
      throw Error('Unsupported file or LFS pointer at ' + entry.path)
    const target = moves.find((m) => m.path === entry.path)?.target ?? entry.path
    const result = /\.md$/i.test(entry.path)
      ? rewrite(entry.path, new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes), moves)
      : null
    if (target === entry.path && !result?.edits.length) continue
    if (!safe(entry.path)) throw Error('Unsupported path for automatic edits: ' + entry.path)
    changes.push({
      path: entry.path,
      target: assertSafeRepoPath(target),
      before: bytes,
      after: result?.edits.length ? utf8.encode(result.after) : bytes,
      edits: result?.edits ?? [],
    })
  }
  return { base: snapshot.base, moves, changes }
}
export type Plan = Awaited<ReturnType<typeof prepare>>
export function archivePlan(plan: Plan) {
  const files: ZipEntry[] = []
  for (const c of plan.changes)
    files.push({ path: 'before/' + c.path, data: c.before }, { path: 'after/' + c.target, data: c.after })
  const manifest = {
    base: plan.base,
    moves: plan.moves,
    inverse: plan.moves.map((m) => ({ path: m.target, target: m.path })),
    links: plan.changes.map((c) => ({ path: c.path, edits: c.edits })),
  }
  files.push(
    { path: 'manifest.json', data: utf8.encode(JSON.stringify(manifest, null, 2)) },
    {
      path: 'RESTORE.txt',
      data: utf8.encode(
        'On a clean branch, verify the files still match after/. Reverse only the listed moves in manifest.json, then restore every file from before/ at its original relative path. Review git diff before committing. For a merged organizer PR, use GitHub Revert.',
      ),
    },
  )
  return createZip(files)
}
