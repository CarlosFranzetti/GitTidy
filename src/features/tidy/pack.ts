import { safeZipPath, type ZipEntry } from '../../lib/zip'

/**
 * A change the user has approved but not yet applied.
 *
 * Files travel in the pull request. Settings (description, topics, homepage)
 * are not files, so they cannot: they are applied through the API once the
 * same confirmation is accepted, and listed in the pull request for the record.
 */
export type QueuedChange =
  | {
      kind: 'file'
      path: string
      label: string
      /** `null` when the file does not exist yet. */
      before: string | Uint8Array | null
      after: string | Uint8Array
    }
  | {
      kind: 'setting'
      field: 'description' | 'topics' | 'homepage'
      label: string
      before: string
      after: string
    }

export function tidyPackFileName(repoName: string): string {
  const safe = repoName.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'repo'
  return `${safe}-TidyPack.zip`
}

function bytes(value: string | Uint8Array): Uint8Array {
  return typeof value === 'string' ? new TextEncoder().encode(value) : value
}

/** One line per change, readable in a pull request and in the pack. */
function describe(change: QueuedChange): string {
  if (change.kind === 'setting') {
    return `- **${change.label}** (repo setting): ${quote(change.before) || '_not set_'} → ${quote(change.after)}`
  }
  return `- **${change.label}**: \`${change.path}\` ${change.before === null ? 'added' : 'updated'}`
}

/** Model output and repo text land in markdown; keep it on one inert line. */
function quote(value: string): string {
  const flat = value.replace(/\s+/g, ' ').trim()
  if (!flat) return ''
  const short = flat.length > 200 ? `${flat.slice(0, 197)}…` : flat
  return `\`${short.replace(/`/g, "'")}\``
}

export function buildPullRequestBody(repoFullName: string, changes: QueuedChange[]): string {
  const files = changes.filter((change) => change.kind === 'file')
  const settings = changes.filter((change) => change.kind === 'setting')

  return [
    `Tidy-up for \`${repoFullName}\`, prepared with [GitTidy](https://git-tidy.vercel.app) and approved item by item before this pull request was opened.`,
    '',
    '## Files in this pull request',
    files.length ? files.map(describe).join('\n') : '_None._',
    '',
    '## Repo settings changed alongside it',
    settings.length
      ? `${settings.map(describe).join('\n')}\n\nThese are settings, not files, so they were applied directly when this was confirmed and are listed here for the record.`
      : '_None._',
    '',
    'Nothing here is merged until you merge it. Close the pull request to discard the file changes.',
  ].join('\n')
}

/**
 * Everything that changed, old and new, as zip entries:
 * `before/<path>`, `after/<path>` and a CHANGES.md summary.
 */
export function buildTidyPack(
  repoFullName: string,
  changes: QueuedChange[],
  now = new Date(),
): ZipEntry[] {
  const entries: ZipEntry[] = []
  const settings: string[] = []

  for (const change of changes) {
    if (change.kind === 'file') {
      const path = safeZipPath(change.path)
      if (change.before !== null) entries.push({ path: `before/${path}`, data: bytes(change.before) })
      entries.push({ path: `after/${path}`, data: bytes(change.after) })
    } else {
      settings.push(`## ${change.label}\n\nBefore: ${change.before || '(not set)'}\n\nAfter: ${change.after}`)
    }
  }

  const summary = [
    `# TidyPack for ${repoFullName}`,
    '',
    'Old files are under `before/`, new ones under `after/`, at the paths they have in the repo.',
    '',
    changes.length ? changes.map(describe).join('\n') : '_No changes._',
    ...(settings.length ? ['', '# Repo settings', '', settings.join('\n\n')] : []),
    '',
  ].join('\n')

  const info = [
    `# Archive info`,
    '',
    `- Repository: ${repoFullName}`,
    `- Made: ${now.toISOString().slice(0, 10)} with GitTidy (https://git-tidy.vercel.app)`,
    `- Changes: ${changes.length}`,
    '',
    'The contents reflect what was approved in GitTidy at that moment, whether or not it was then written to GitHub.',
    '',
  ].join('\n')

  return [{ path: 'CHANGES.md', data: bytes(summary) }, { path: 'info.md', data: bytes(info) }, ...entries]
}
