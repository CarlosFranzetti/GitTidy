import type { RepoRecord } from '../../types/repo'

export function missingDocuments(repo: RepoRecord, paths: string[]) {
  const known = new Set(paths.map((path) => path.toLowerCase()))
  const files = paths.filter((path) => /^[\w./-]+$/.test(path))
  const entry = files.find((path) => /^(src\/)?(main|index|app)\.[a-z]+$/i.test(path))
  const tests = files.find((path) => /\.(test|spec)\.[a-z]+$|^tests?\/.*\.py$/.test(path))
  const manifest = files.find((path) =>
    /^(package.json|Cargo.toml|pyproject.toml|go.mod|Gemfile|requirements.txt)$/.test(path),
  )
  const facts = [
    repo.language && '- Primary language • ' + repo.language,
    entry && '- Start reading at `' + entry + '`.',
    manifest && '- Check `' + manifest + '` for dependencies.',
    tests && '- Follow the test pattern in `' + tests + '`.',
  ]
    .filter(Boolean)
    .join('\n')
  const intro = repo.description.trim() || 'Describe the intended audience and the problem this solves.'
  const guide =
    'Read the adjacent code before changing behavior. Keep credentials out of fixtures and logs. Run relevant checks and report any you skipped.'
  const security =
    'Report vulnerabilities privately to the maintainers. Include the affected version, impact and minimal steps to reproduce. Remove tokens and personal information. Please avoid posting details in public issues.'
  const drafts: Record<string, string> = {
    'CONTRIBUTING.md':
      'Start a branch from `' +
      repo.defaultBranch +
      '`. Keep each pull request focused on one change.\n\n' +
      facts +
      '\n\n## Review checklist\n\n- [ ] Explain the problem and expected behavior.\n- [ ] Add a regression check or manual verification steps.\n- [ ] Update examples affected by this change.',
    'SECURITY.md':
      security + '\n\n## Private contact\n\n[Add a monitored security channel before publishing.]',
    'CHANGELOG.md':
      '## Unreleased\n\nRecord user-facing changes here. Link each change to its pull request and document migration steps for breaking changes.',
    'CODE_OF_CONDUCT.md':
      'Treat contributors with respect. Discuss technical decisions without personal attacks. Harassment, intimidation and disclosing private information are unacceptable.\n\nContact [maintainer contact] privately with concerns. Maintainers may remove posts or restrict participation.',
    'SUPPORT.md':
      'For usage questions, include your environment, expected behavior, and the smallest example that shows the problem. Redact confidential data.\n\n' +
      security,
    'PRD.md':
      intro +
      '\n\n## Primary workflow\n\n- Audience and goal\n- First successful outcome\n- Failure and recovery\n\n## Acceptance criteria\n\n- [ ] A new user completes the primary workflow using the README.\n- [ ] Failure states offer a clear next step.\n\n## Implementation clues\n\n' +
      facts,
    'TDD.md':
      intro +
      '\n\n## Implementation\n\n' +
      facts +
      '\n\n## Design review\n\n- [ ] Document data flow and trust boundaries.\n- [ ] Define error handling and rollback.\n- [ ] Cover the primary workflow in tests.',
    'memorystate.md':
      '## Current project context\n\n' +
      facts +
      '\n\n## Next session\n\nRecord the last verified change, outstanding questions and next step. Keep credentials out of this file.',
    'AGENTS.md': facts + '\n\n' + guide,
    'CLAUDE.md': facts + '\n\n' + guide,
    'GEMINI.md': facts + '\n\n' + guide,
    '.github/PULL_REQUEST_TEMPLATE.md':
      '## What changed and why?\n\n## How to verify\n\n- [ ] Tested the affected workflow\n- [ ] Checked documentation and migration impact\n- [ ] Removed sensitive data',
  }
  for (const path of Object.keys(drafts)) {
    const name = path.split('/').pop()!.toLowerCase()
    if (
      (name === 'memorystate.md' && paths.some((p) => /(^|\/)memory.*\.md$/i.test(p))) ||
      (name === 'tdd.md' && paths.some((p) => /(^|\/)(tdd|tech.*spec|spec).*\.md$/i.test(p))) ||
      ['', '.github/', 'docs/'].some((prefix) => known.has(prefix + name)) ||
      (path.startsWith('.github/') &&
        ((known.has('.github') && !paths.some((p) => p.startsWith('.github/'))) ||
          paths.some((p) => /^\.github\/pull_request_template\//i.test(p))))
    ) {
      delete drafts[path]
    } else {
      drafts[path] =
        '# ' + repo.name + ' · ' + name.slice(0, -3).replaceAll('_', ' ') + '\n\n' + drafts[path] + '\n'
    }
  }
  return drafts
}

export function suggestMoves(paths: string[]) {
  const known = new Set(paths.map((path) => path.toLowerCase()))
  return paths.flatMap((path) => {
    if (
      !/^(?:[a-zA-Z0-9][a-zA-Z0-9_.-]*(?:guide|notes|spec)|guide|notes|architecture|design|tutorial|setup|roadmap)\.md$/i.test(
        path,
      )
    )
      return []
    const target = 'docs/' + path
    return known.has(target.toLowerCase()) || (known.has('docs') && !paths.some((p) => p.startsWith('docs/')))
      ? []
      : [{ path, target }]
  })
}

// Emit commands only for known patterns. Repository filenames are untrusted.
export function moveScript(paths: string[]) {
  const moves = suggestMoves(paths)
  return [
    '#!/bin/sh',
    'set -eu',
    '# Review from the root of a clean working branch. Check relative links after moving.',
    'test -d .git && test -z "$(git status --porcelain)" || { echo "Use a clean repository root"; exit 1; }',
    'test ! -L docs',
    ...moves.map(
      ({ path, target }) =>
        "test -f '" +
        path +
        "' && test ! -L '" +
        path +
        "' && test ! -e '" +
        target +
        "' && test ! -L '" +
        target +
        "' || exit 1",
    ),
    'mkdir -p docs',
    ...moves.map(({ path, target }) => "git mv -- '" + path + "' '" + target + "'"),
    'git diff --cached --stat',
    '',
  ].join('\n')
}
