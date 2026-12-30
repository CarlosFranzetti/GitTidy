import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Markdown } from './markdown'
import { moveScript, suggestMoves, missingDocuments } from '../features/docs/drafts'
import type { RepoRecord } from '../types/repo'

describe('documentation review', () => {
  it('renders mixed HTML while stripping active attributes and elements', () => {
    const { container } = render(
      <Markdown>
        {
          '<p align="center"><b>Hello</b><img src="https://example.org/logo.png" alt="Logo" onerror="alert(1)" /><script>alert(1)</script></p>'
        }
      </Markdown>,
    )
    expect(screen.getByText('Hello').tagName).toBe('B')
    expect(screen.getByAltText('Logo')).not.toHaveAttribute('onerror')
    expect(container.querySelector('script')).toBeNull()
  })
  it('omits existing policy documents and includes real file hints', () => {
    const repo = { name: 'Example', defaultBranch: 'main', description: 'Tool' } as RepoRecord
    const drafts = missingDocuments(repo, [
      'docs/security.md',
      '.github/Contributing.md',
      'src/main.ts',
      'package.json',
    ])
    expect(drafts['SECURITY.md']).toBeUndefined()
    expect(drafts['CONTRIBUTING.md']).toBeUndefined()
    expect(drafts['AGENTS.md']).toContain('src/main.ts')
  })
  it('rejects shell syntax, subdirectories and destination collisions', () => {
    const paths = [
      'README.md',
      'design.md',
      'guide.md',
      'docs/GUIDE.md',
      '$(test)notes.md',
      'src/setup.md',
      '-fnotes.md',
    ]
    expect(suggestMoves(paths)).toEqual([{ path: 'design.md', target: 'docs/design.md' }])
    expect(moveScript(paths)).not.toContain('$(test)')
    expect(moveScript(paths)).toContain("git mv -- 'design.md' 'docs/design.md'")
  })
})
