import type { RepoRecord } from '../../types/repo'
import type { Scan } from '../../lib/scans'
import { analyzeRepository } from './analysis'

const checks: Record<string, RegExp> = {
  README: /^readme(\..+)?$/i,
  Logo: /logo.*\.(svg|png|webp|jpe?g)$/i,
  Favicon: /favicon|^icon\.(png|svg|ico)$/i,
  'CLAUDE.md': /^claude\.md$/i,
  'AGENTS.md': /^agents\.md$/i,
  PRD: /^(prd|product.requirements).*\.md$/i,
  'TDD / spec': /^(tdd|tech.*spec|spec).*\.md$/i,
  Changelog: /^(history|changelog).*\.md$/i,
  Memory: /memory.*\.md$/i,
  License: /^(licen[cs]e|copying)/i,
  '.env.example': /^\.env\.(example|template|sample)$/i,
  'vercel.json': /^vercel\.json$/i,
  Contributing: /^contributing\.md$/i,
}
export const files = [...Object.keys(checks), 'CI', 'Tags']
export const columns = [
  'Overall',
  'Health',
  'Complete',
  ...files,
  'Stack',
  'Database',
  'Deploy',
  'npm',
  'Last push',
]
export type Value = string | number | undefined
type Part = { k: string; got: number; max: number; note?: string }
export type Report = {
  cells: Record<string, Value>
  health: Part[]
  complete: Part[]
  notes: string[]
  facts: string[]
  date: string
}

export function reportFor(repo: RepoRecord, scan?: Scan): Report {
  const cells: Report['cells'] = {
    Stack: repo.language,
    Deploy: repo.homepage ? 'Link only' : 'No link',
    'Last push': repo.pushedAt?.slice(0, 10),
  }
  const notes = repo.issues
    .filter((issue) => repo.isReadmeChecked || issue.type !== 'readme')
    .map((issue) => issue.detail)
  const facts: string[] = []
  const result: Report = { cells, health: [], complete: [], notes, facts, date: '' }
  if (!scan || scan.updatedAt !== repo.updatedAt) return result
  result.date = scan.checkedAt
  const analysis = analyzeRepository(
    repo,
    scan.paths.map((path) => ({ path })),
    '',
    { isTreeTruncated: scan.truncated },
  ).facts
  const names = scan.paths.map((path) => path.split('/').pop()!)
  for (const [label, re] of Object.entries(checks)) {
    cells[label] = names.some((name) => re.test(name)) ? 1 : scan.truncated ? undefined : 0
  }
  // Only a root, .github or docs README is eligible for the GitHub landing page.
  cells.README =
    scan.words || scan.paths.some((p) => /^(?:(?:docs|\.github)\/)?readme(\..+)?$/i.test(p))
      ? 1
      : scan.truncated
        ? undefined
        : 0
  cells.Tags = scan.tags === undefined ? undefined : Number(scan.tags)
  cells.CI = analysis.hasCi ? 1 : scan.truncated ? undefined : 0
  const has = (re: RegExp) => scan.paths.some((path) => re.test(path))
  const detect = (map: Record<string, RegExp>) =>
    Object.entries(map)
      .filter(([, re]) => has(re))
      .map(([label]) => label)
  cells.Stack =
    [
      ...detect({
        Next: /next\.config\./,
        Vite: /vite\.config\./,
        Node: /package\.json$/,
        Rust: /Cargo\.toml$/,
        Python: /pyproject\.toml$/,
      }),
      ...analysis.languages,
    ].join(', ') || repo.language
  cells.Database =
    detect({ Supabase: /supabase\//i, Prisma: /schema\.prisma$/, SQLite: /\.sqlite3?$/, SQL: /\.sql$/ }).join(
      ', ',
    ) || undefined
  facts.push(
    `${scan.paths.length} files · ${analysis.testFiles} tests · ${analysis.docs} Markdown files · ${scan.words} README words`,
  )
  if (scan.truncated) {
    notes.unshift('Partial tree. Health and completeness withheld.')
    return result
  }
  const part = (k: string, ok: boolean, max: number): Part => ({ k, got: ok ? max : 0, max })
  result.health = [
    part('Tests', analysis.testFiles > 0, 25),
    part('CI files', analysis.hasCi, 25),
    part('No tracked .env', !analysis.envFiles.length, 25),
    part('No generated or stray files', !(analysis.buildOutput.length || analysis.junk.length), 25),
  ]
  result.complete = [
    { k: 'Presentation', got: Math.round(repo.score * 0.5), max: 50 },
    ...['Logo', 'Favicon', 'Changelog', 'License', 'Contributing'].map((key) => part(key, !!cells[key], 10)),
  ]
  for (const p of [...result.health, ...result.complete.slice(1)])
    if (!p.got)
      notes.push(
        {
          Tests: 'Add a smoke test for the main workflow.',
          'CI files': 'Run tests on pull requests.',
          'No tracked .env': 'Review tracked environment files and rotate any exposed secrets.',
          'No generated or stray files': 'Review generated files and ignore local artifacts.',
          License: 'Clarify reuse rights.',
          Changelog: 'Record the latest user-facing change.',
          Contributing: 'Document how to develop and submit changes.',
        }[p.k] ?? `Add a ${p.k.toLowerCase()} if relevant.`,
      )
  cells.Health = result.health.reduce((s, p) => s + p.got, 0)
  cells.Complete = result.complete.reduce((s, p) => s + p.got, 0)
  cells.Overall = Math.round((cells.Health + cells.Complete) / 2)
  return result
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}
const str = (value: unknown) => (typeof value === 'string' ? value : '')
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
function parts(value: unknown) {
  return array(value)
    .map(object)
    .map((p) => ({ k: str(p.k), got: number(p.got) ?? 0, max: number(p.max) ?? 0, note: str(p.note) }))
}

// Read only known fields. Never execute the archive's HTML or load remote data.
export function readSnapshot(data: unknown) {
  const root = object(data)
  const reports = new Map<string, Report>()
  for (const repo of array(root.repos).map(object)) {
    if (!str(root.owner) || !str(repo.name)) continue
    const f = object(repo.files),
      v = object(repo.vercel),
      audit = object(repo.audit)
    const readme = object(repo.readme)
    const latest = object(v.latest)
    const prod = object(v.prod)
    const state = str(object(v.prod).state) || str(object(v.latest).state)
    const cells: Report['cells'] = {
      Overall: number(repo.overall),
      Health: number(repo.health_score),
      Complete: number(repo.complete_score),
      Stack: array(repo.stack).map(str).join(', '),
      Database: array(repo.databases).map(str).join(', '),
      Deploy: state ? `Vercel ${state}` : str(repo.link_status) || str(repo.kind),
      npm: number(audit.total),
      'Last push': str(repo.pushed_at).slice(0, 10),
    }
    const keys = [
      'readme',
      'logo',
      'favicon',
      'claude_md',
      'agents_md',
      'prd',
      'tdd',
      'history',
      'memory',
      'license_file',
      'env_example',
      'vercel_json',
      'contributing',
      'ci',
    ]
    keys.forEach((key, i) => {
      cells[files[i]] = Number(Boolean(f[key] || (key === 'license_file' && repo.license)))
    })
    if (!array(repo.databases).length && !number(repo.api_routes) && !f.env_example)
      cells['.env.example'] = undefined
    if (repo.kind !== 'web' && !f.vercel_json) cells['vercel.json'] = undefined
    cells.Tags = Number(array(repo.tags).length > 0)
    reports.set(`${root.owner}/${repo.name}`.toLowerCase(), {
      cells,
      date: str(root.generated),
      health: parts(repo.health),
      complete: parts(repo.complete),
      notes: array(repo.improvements).map(str).filter(Boolean),
      facts: [
        `${number(repo.file_count) ?? '?'} files · ${number(repo.test_file_count) ?? '?'} tests · ${number(repo.commits_30d) ?? '?'} commits in 30 days · ${array(repo.open_prs).length} open PRs · ${array(repo.open_issue_list).length} open issues`,
        `Languages · ${array(repo.languages).map(str).join(', ') || 'unknown'} · License · ${str(repo.license) || str(f.license_file) || 'unconfirmed'}`,
        `${repo.commits_capped ? '400+' : (number(repo.commits_in_window) ?? '?')} commits in window · ${array(repo.branches).length} branches · Tags · ${array(repo.tags).map(str).join(', ') || 'none'}`,
        `README · ${number(readme.words) ?? '?'} words · Homepage · ${str(repo.link_status) || 'unchecked'}`,
        str(v.name) &&
          `Vercel · ${str(v.name)} · ${str(v.framework)} · Node ${str(v.node) || '?'} · ${str(prod.note)}`,
        ...array(repo.open_prs)
          .map(object)
          .map((p) => `PR · ${str(p.title)} · ${str(p.created).slice(0, 10)}`),
        ...array(repo.open_issue_list)
          .map(object)
          .map((p) => `Issue · ${str(p.title)} · ${str(p.created).slice(0, 10)}`),
        state
          ? `Latest Vercel build ${str(latest.at)} ${str(object(v.latest).state)} · ${array(v.domains).map(str).join(', ')}`
          : '',
        cells.npm !== undefined
          ? `npm · ${number(audit.critical) ?? '?'} critical · ${number(audit.high) ?? '?'} high · ${number(audit.moderate) ?? '?'} moderate`
          : '',
      ].filter(Boolean),
    })
  }
  return reports
}
