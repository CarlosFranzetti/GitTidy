import type { RepoRecord } from '../../types/repo'
import type { GitHubRepoResponse } from './types'
import { scoreRepository } from '../repos/scoring'

export function normalizeGitHubRepo(
  repo: GitHubRepoResponse,
  /** Leave out when the README has not been fetched; the list call does not include it. */
  checkedReadmeWords?: number,
): RepoRecord {
  const readmeWordCount = checkedReadmeWords ?? 0
  const description = repo.description ?? ''
  const homepage = repo.homepage ?? ''
  const topics = repo.topics ?? []
  const { score, scoreBreakdown, checklist, issues } = scoreRepository({
    description,
    homepage,
    topics,
    readmeWordCount,
  })

  return {
    id: repo.id,
    name: repo.name,
    fullName: repo.full_name,
    description,
    private: repo.private,
    language: repo.language ?? 'Unknown',
    updatedAt: repo.updated_at,
    pushedAt: repo.pushed_at,
    createdAt: repo.created_at,
    homepage,
    topics,
    defaultBranch: repo.default_branch,
    readmeWordCount,
    stars: repo.stargazers_count ?? 0,
    isArchived: repo.archived ?? false,
    isFork: repo.fork ?? false,
    isReadmeChecked: checkedReadmeWords !== undefined,
    score,
    scoreBreakdown,
    checklist,
    issues,
  }
}
