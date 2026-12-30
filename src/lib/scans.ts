import { readStored, writeStored } from './storage'
import { scoreRepository } from '../features/repos/scoring'
import type { RepoRecord } from '../types/repo'

export type Scan = {
  updatedAt: string
  words: number
  paths: string[]
  truncated: boolean
  checkedAt: string
  tags?: boolean
}
export function checked(repo: RepoRecord, scan: Scan) {
  const readmeWordCount = scan.words
  return { ...repo, readmeWordCount, isReadmeChecked: true, ...scoreRepository({ ...repo, readmeWordCount }) }
}
export function restore(login: string, repos: RepoRecord[]) {
  const scans: Record<number, Scan> = {}
  for (const repo of repos) {
    try {
      const scan = JSON.parse(readStored('gittidy.scan.' + login + '.' + repo.id) ?? 'null')
      if (scan?.updatedAt === repo.updatedAt && Array.isArray(scan.paths) && Number.isInteger(scan.words))
        scans[repo.id] = scan
    } catch {
      /* Ignore corrupt cache */
    }
  }
  return scans
}
export function remember(login: string, id: number, scan: Scan) {
  const key = 'gittidy.scan.' + login + '.' + id
  const lite = { ...scan, paths: [], truncated: true }
  return (
    (scan.paths.length < 3000 && writeStored(key, JSON.stringify(scan))) ||
    writeStored(key, JSON.stringify(lite))
  )
}
export async function syncScores(token: string, rows: { id: number; updatedAt: string; words: number }[]) {
  const response = await fetch('/api/scores', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-GitHub-Token': token },
    body: JSON.stringify({ rows }),
  })
  if (!response.ok) throw new Error('Score sync unavailable')
  return (await response.json()) as { id: number; updatedAt: string; words: number }[]
}
