import type { RepoRecord } from '../../types/repo'

export type TreeEntry = { path: string; size?: number; type?: string }

export type Finding = { severity: 'serious' | 'fix' | 'nice'; text: string }

export type RepoAnalysis = {
  facts: {
    files: number
    testFiles: number
    docs: number
    hasCi: boolean
    license: string
    languages: string[]
    envFiles: string[]
    buildOutput: string[]
    junk: string[]
    largeFiles: string[]
    agentDocs: string[]
    isTemplateReadme: boolean
    isTreeTruncated: boolean
  }
  strengths: string[]
  problems: Finding[]
  questions: string[]
}

const LANGUAGE_BY_EXT: Record<string, string> = {
  ts: 'TypeScript', tsx: 'TypeScript', js: 'JavaScript', jsx: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript',
  py: 'Python', rb: 'Ruby', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', swift: 'Swift',
  c: 'C', h: 'C/C++', cpp: 'C++', cc: 'C++', hpp: 'C++', cs: 'C#', php: 'PHP', dart: 'Dart',
  html: 'HTML', css: 'CSS', scss: 'CSS', vue: 'Vue', svelte: 'Svelte', sql: 'SQL', sh: 'Shell',
}

const BUILD_DIRS = ['node_modules', 'dist', 'build', '.next', 'out', 'coverage', 'test-results', 'playwright-report', '.vercel']
const LARGE_FILE_BYTES = 5 * 1024 * 1024

/** Starter-template phrases that mean nobody has written this README yet. */
const TEMPLATE_README =
  /lovable\.dev|welcome to your lovable project|this template provides a minimal setup|getting started with create react app|react \+ typescript \+ vite\n|^# react \+ vite/im

const SEVERITY_ORDER: Record<Finding['severity'], number> = { serious: 0, fix: 1, nice: 2 }

function basename(path: string) {
  return path.slice(path.lastIndexOf('/') + 1)
}

function isTestFile(path: string) {
  const lower = path.toLowerCase()
  return (
    /(^|\/)(tests?|__tests__|e2e|spec)\//.test(lower) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(lower) ||
    /(^|\/)test_[^/]+\.py$|_test\.(py|go)$/.test(lower)
  )
}

/**
 * Reads what a repo is made of from its file tree and README, without
 * downloading the code. Pure, so the rules can be tested without a network.
 */
export function analyzeRepository(
  repo: Pick<RepoRecord, 'description' | 'homepage' | 'topics' | 'readmeWordCount' | 'isFork'>,
  tree: TreeEntry[],
  readme: string,
  options: { isTreeTruncated?: boolean } = {},
): RepoAnalysis {
  const files = tree.filter((entry) => entry.type === undefined || entry.type === 'blob')
  const paths = files.map((entry) => entry.path)

  const bytesByLanguage = new Map<string, number>()
  for (const file of files) {
    const ext = basename(file.path).split('.').pop()?.toLowerCase() ?? ''
    const language = LANGUAGE_BY_EXT[ext]
    if (!language || BUILD_DIRS.some((dir) => file.path.startsWith(`${dir}/`))) continue
    bytesByLanguage.set(language, (bytesByLanguage.get(language) ?? 0) + (file.size ?? 1))
  }
  const languages = [...bytesByLanguage.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name)

  const facts: RepoAnalysis['facts'] = {
    files: files.length,
    testFiles: paths.filter(isTestFile).length,
    docs: paths.filter((path) => /\.md$/i.test(path)).length,
    hasCi: paths.some((path) => /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(path)),
    license: paths.find((path) => !path.includes('/') && /^(licen[cs]e|copying)/i.test(path)) ?? '',
    languages,
    envFiles: paths.filter((path) => /^\.env(\.[^/]+)?$/.test(basename(path)) && !/\.(example|sample|template)$/i.test(path)),
    buildOutput: BUILD_DIRS.filter((dir) => paths.some((path) => path.startsWith(`${dir}/`))),
    junk: paths.filter((path) => /^(\.DS_Store|Thumbs\.db)$|\.(bak|orig|swp)$/.test(basename(path))).slice(0, 5),
    largeFiles: files.filter((file) => (file.size ?? 0) > LARGE_FILE_BYTES).map((file) => file.path).slice(0, 5),
    agentDocs: paths.filter((path) => !path.includes('/') && /^(CLAUDE|AGENTS|GEMINI)\.md$/.test(path)),
    isTemplateReadme: TEMPLATE_README.test(readme),
    isTreeTruncated: Boolean(options.isTreeTruncated),
  }

  const strengths: string[] = []
  if (facts.testFiles > 0) strengths.push(`${facts.testFiles} test file${facts.testFiles === 1 ? '' : 's'}`)
  if (facts.hasCi) strengths.push('Continuous integration is set up')
  if (facts.license) strengths.push(`Has a license (${facts.license})`)
  if (facts.docs > 3) strengths.push(`${facts.docs} markdown docs`)
  if (repo.homepage.trim()) strengths.push('Has a live link')
  if (repo.topics.length >= 3) strengths.push(`${repo.topics.length} topics`)

  const problems: Finding[] = []
  if (facts.envFiles.length) {
    problems.push({ severity: 'serious', text: `Committed environment file: ${facts.envFiles.join(', ')}. Check it for keys and rotate any that are secret.` })
  }
  if (facts.largeFiles.length) {
    problems.push({ severity: 'serious', text: `Large files over 5 MB: ${facts.largeFiles.join(', ')}. Check they are yours to publish.` })
  }
  if (facts.buildOutput.length) {
    problems.push({ severity: 'fix', text: `Build output is committed: ${facts.buildOutput.join(', ')}/. Add it to .gitignore and remove it.` })
  }
  if (facts.isTemplateReadme) problems.push({ severity: 'fix', text: 'The README is still the starter template.' })
  else if (repo.readmeWordCount < 80) problems.push({ severity: 'fix', text: 'The README is too short to explain the project.' })
  if (!repo.description.trim()) problems.push({ severity: 'fix', text: 'No description, so it shows blank in search and on your profile.' })
  if (!repo.homepage.trim()) problems.push({ severity: 'fix', text: 'No live link to try it.' })
  if (repo.topics.length < 3) problems.push({ severity: 'fix', text: 'Fewer than 3 topics, so topic search will not find it.' })
  if (!facts.license && !repo.isFork) problems.push({ severity: 'nice', text: 'No license, so others cannot legally reuse it.' })
  if (facts.testFiles === 0) problems.push({ severity: 'nice', text: 'No tests found.' })
  if (facts.junk.length) problems.push({ severity: 'nice', text: `Stray files: ${facts.junk.join(', ')}.` })
  problems.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])

  const questions: string[] = []
  if (!repo.description.trim() || facts.isTemplateReadme || repo.readmeWordCount < 80) {
    questions.push('In one sentence, what does it do and who is it for?')
  }
  if (!repo.homepage.trim()) questions.push('Is it deployed anywhere? If so, where?')
  questions.push('What part are you proudest of?')
  questions.push('Is it finished, in progress or parked?')
  if (!facts.license && !repo.isFork) questions.push('Should other people be allowed to reuse it?')

  return { facts, strengths, problems, questions }
}

/**
 * A short, plain summary of the analysis and the owner's answers for the AI
 * prompt. Capped, because the server caps the field too.
 */
export function analysisNotes(
  analysis: RepoAnalysis | null,
  answers: Record<string, string>,
  limit = 1400,
): string {
  const lines: string[] = []
  if (analysis) {
    const { facts } = analysis
    lines.push(
      `Facts read from the repo: ${facts.files} files; languages ${facts.languages.join(', ') || 'unknown'}; ${facts.testFiles} test files; ${facts.hasCi ? 'has CI' : 'no CI'}; ${facts.license ? `license ${facts.license}` : 'no license'}.`,
    )
    if (facts.isTemplateReadme) lines.push('The current README is an unedited starter template: ignore its content.')
  }
  for (const [question, answer] of Object.entries(answers)) {
    if (answer.trim()) lines.push(`Owner, asked "${question}": ${answer.trim()}`)
  }
  const text = lines.join('\n')
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
}
