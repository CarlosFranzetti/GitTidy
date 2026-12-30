export type GitHubRepoResponse = {
  id: number
  name: string
  full_name: string
  description: string | null
  private: boolean
  language: string | null
  updated_at: string
  pushed_at?: string
  created_at?: string
  homepage: string | null
  topics?: string[]
  default_branch: string
  stargazers_count?: number
  archived?: boolean
  fork?: boolean
}

export type GitHubReadmeResponse = {
  name: string
  path: string
  sha: string
  content: string
  encoding: string
}

export type GitHubViewerResponse = {
  login: string
  name: string | null
}
