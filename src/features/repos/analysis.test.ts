import { describe, expect, it } from 'vitest'
import { analysisNotes, analyzeRepository } from './analysis'

const REPO = { description: 'A tidy demo app', homepage: 'https://demo.example', topics: ['a', 'b', 'c'], readmeWordCount: 300, isFork: false }

const tree = (...paths: Array<string | [string, number]>) =>
  paths.map((entry) => (typeof entry === 'string' ? { path: entry, type: 'blob', size: 100 } : { path: entry[0], type: 'blob', size: entry[1] }))

describe('analyzeRepository', () => {
  it('finds tests, CI, license, docs and languages', () => {
    const { facts, strengths } = analyzeRepository(
      REPO,
      tree('LICENSE', 'README.md', 'docs/a.md', 'docs/b.md', 'docs/c.md', '.github/workflows/ci.yml', ['src/app.ts', 5000], 'src/app.test.ts', 'e2e/flow.spec.ts', ['style.css', 10]),
      '# Demo',
    )
    expect(facts.testFiles).toBe(2)
    expect(facts.hasCi).toBe(true)
    expect(facts.license).toBe('LICENSE')
    expect(facts.docs).toBe(4)
    expect(facts.languages).toEqual(['TypeScript', 'CSS'])
    expect(strengths).toContain('Continuous integration is set up')
  })

  it('treats a committed .env as serious, but not .env.example', () => {
    const { facts, problems } = analyzeRepository(REPO, tree('.env', '.env.local', '.env.example', 'app/.env.production'), '')
    expect(facts.envFiles).toEqual(['.env', '.env.local', 'app/.env.production'])
    expect(problems[0].severity).toBe('serious')
  })

  it('flags build output, large files and junk', () => {
    const { facts } = analyzeRepository(
      REPO,
      tree('node_modules/x/index.js', 'dist/app.js', ['assets/big.bin', 6 * 1024 * 1024], '.DS_Store', 'game.js.bak'),
      '',
    )
    expect(facts.buildOutput).toEqual(['node_modules', 'dist'])
    expect(facts.largeFiles).toEqual(['assets/big.bin'])
    expect(facts.junk).toEqual(['.DS_Store', 'game.js.bak'])
  })

  it('does not count vendored code as the project language', () => {
    const { facts } = analyzeRepository(REPO, tree(['node_modules/lib/huge.js', 900000], ['main.py', 100]), '')
    expect(facts.languages).toEqual(['Python'])
  })

  it('spots an untouched starter README', () => {
    const { facts, problems } = analyzeRepository(REPO, [], 'Welcome to your Lovable project\n\n## Project info')
    expect(facts.isTemplateReadme).toBe(true)
    expect(problems.some((p) => p.text.includes('starter template'))).toBe(true)
  })

  it('asks what it is for when nothing explains it', () => {
    const bare = { ...REPO, description: '', homepage: '', topics: [], readmeWordCount: 0 }
    const { questions, problems } = analyzeRepository(bare, [], '')
    expect(questions[0]).toBe('In one sentence, what does it do and who is it for?')
    expect(questions).toContain('Is it deployed anywhere? If so, where?')
    expect(questions).toContain('Should other people be allowed to reuse it?')
    expect(problems.map((p) => p.severity)).toEqual([...problems.map((p) => p.severity)].sort((a, b) => ['serious', 'fix', 'nice'].indexOf(a) - ['serious', 'fix', 'nice'].indexOf(b)))
  })

  it('does not nag a fork about its license', () => {
    const { problems, questions } = analyzeRepository({ ...REPO, isFork: true }, tree('index.js'), '')
    expect(problems.some((p) => p.text.includes('license'))).toBe(false)
    expect(questions.some((q) => q.includes('reuse'))).toBe(false)
  })
})

describe('analysisNotes', () => {
  const analysis = analyzeRepository(REPO, tree('src/a.ts', 'LICENSE'), 'Welcome to your Lovable project')

  it('summarises facts and the owner answers, skipping blank answers', () => {
    const notes = analysisNotes(analysis, { 'What is it?': 'A bathroom finder for NYC', 'Blank?': '  ' })
    expect(notes).toContain('languages TypeScript')
    expect(notes).toContain('starter template: ignore its content')
    expect(notes).toContain('Owner, asked "What is it?": A bathroom finder for NYC')
    expect(notes).not.toContain('Blank?')
  })

  it('respects the length cap', () => {
    expect(analysisNotes(analysis, { q: 'x'.repeat(5000) }, 300)).toHaveLength(300)
  })

  it('works with no analysis yet', () => {
    expect(analysisNotes(null, { q: 'yes' })).toBe('Owner, asked "q": yes')
  })
})
