import { GitHubClientError, resolveErrorMessage } from './client'

const GITHUB_API_BASE = 'https://api.github.com'

export type PullRequestFile = {
  path: string
  createOnly?: boolean
  /** Text is sent as UTF-8; bytes are for images and other binary assets. */
  content: string | Uint8Array
}

export type OpenPullRequestInput = {
  owner: string
  repo: string
  token: string
  baseBranch: string
  branchName: string
  title: string
  body: string
  commitMessage: string
  files: PullRequestFile[]
  organizer?: { base: string; moves: { path: string; target: string }[] }
  signal?: AbortSignal
}

export type OpenedPullRequest = { url: string; number: number; branch: string }

/**
 * Paths a tidy pull request may never touch. Workflow files run with the
 * repo's secrets, and proposed content can come from a model, so they are
 * refused outright rather than left to review.
 */
export function assertSafeRepoPath(path: string): string {
  const clean = path.replace(/\\/g, '/').replace(/^\.\//, '')
  const parts = clean.split('/')

  if (
    !clean ||
    clean.startsWith('/') ||
    clean.length > 300 ||
    parts.some((part) => !part || part === '.' || part === '..') ||
    parts[0] === '.git' ||
    /^\.github\/workflows\//i.test(clean)
  ) {
    throw new GitHubClientError(`"${path}" is not a path GitTidy will write to.`, 400)
  }

  return clean
}

export function tidyBranchName(now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\..+$/, '').replace('T', '-')
  return `gittidy/tidy-${stamp}`
}

function toBase64(content: string | Uint8Array): string {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content
  let binary = ''
  // Chunked so a large image does not overflow the argument limit of fromCharCode.
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  }
  return btoa(binary)
}

/**
 * Puts every queued file change into ONE commit on a new branch and opens a
 * pull request for it.
 *
 * Nothing on the default branch changes: the owner still has to merge. That is
 * what lets a whole batch be written after a single confirmation without
 * weakening the "nothing lands unreviewed" promise.
 */
export async function openTidyPullRequest(input: OpenPullRequestInput): Promise<OpenedPullRequest> {
  const { owner, repo, token, signal } = input

  if (input.files.length === 0) {
    throw new GitHubClientError('There are no file changes to put in a pull request.', 400)
  }

  const files = input.files.map((file) => ({ ...file, path: assertSafeRepoPath(file.path) }))
  const base = `/repos/${owner}/${repo}`

  async function call<T>(path: string, body?: unknown): Promise<T> {
    const response = await fetch(`${GITHUB_API_BASE}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })

    if (!response.ok) {
      throw new GitHubClientError(resolveErrorMessage(response.status), response.status)
    }
    return response.json() as Promise<T>
  }

  const ref = await call<{ object: { sha: string } }>(
    `${base}/git/ref/heads/${encodeURIComponent(input.baseBranch)}`,
  )
  const parentSha = ref.object.sha
  if (input.organizer && input.organizer.base !== parentSha)
    throw new GitHubClientError('Branch changed. Scan again before moving files.', 409)
  const parent = await call<{ tree: { sha: string } }>(`${base}/git/commits/${parentSha}`)

  if (files.some((file) => file.createOnly)) {
    const snapshot = await call<{ tree: { path: string }[]; truncated: boolean }>(
      `${base}/git/trees/${parent.tree.sha}?recursive=1`,
    )
    const existing = new Set(snapshot.tree.map((entry) => entry.path.toLowerCase()))
    if (snapshot.truncated || files.some((file) => file.createOnly && existing.has(file.path.toLowerCase())))
      throw new GitHubClientError(
        'Cannot confirm that all new document paths are free. Refresh and review the repository.',
        409,
      )
  }
  const tree: { path: string; mode: string; type: string; sha: string | null }[] = []
  if (input.organizer) {
    const { moves } = input.organizer
    if (
      !moves.length ||
      moves.some(
        (m) =>
          !/^[-a-z0-9_.]+$/i.test(m.path) ||
          m.target !== (/\.md$/i.test(m.path) ? 'docs/' : 'docs/images/') + m.path ||
          !files.some((f) => f.createOnly && f.path === m.target),
      )
    ) {
      throw new GitHubClientError('Invalid organizer move.', 400)
    }
    for (const move of moves)
      tree.push({ path: assertSafeRepoPath(move.path), mode: '100644', type: 'blob', sha: null })
  }
  for (const file of files) {
    const blob = await call<{ sha: string }>(`${base}/git/blobs`, {
      content: toBase64(file.content),
      encoding: 'base64',
    })
    tree.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha })
  }

  const newTree = await call<{ sha: string }>(`${base}/git/trees`, {
    base_tree: parent.tree.sha,
    tree,
  })
  const commit = await call<{ sha: string }>(`${base}/git/commits`, {
    message: input.commitMessage,
    tree: newTree.sha,
    parents: [parentSha],
  })
  await call(`${base}/git/refs`, { ref: `refs/heads/${input.branchName}`, sha: commit.sha })

  const pull = await call<{ html_url: string; number: number }>(`${base}/pulls`, {
    title: input.title,
    head: input.branchName,
    base: input.baseBranch,
    body: input.body,
  })

  return { url: pull.html_url, number: pull.number, branch: input.branchName }
}
