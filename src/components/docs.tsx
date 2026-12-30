import { useMemo, useState } from 'react'
import type { RepoRecord } from '../types/repo'
import { missingDocuments, moveScript, suggestMoves } from '../features/docs/drafts'
import gpl from '../features/docs/GPL-3.txt?raw'
import { Markdown } from './markdown'
import { Button, Card, Muted, TextArea } from './ui'

type Props = {
  repo: RepoRecord
  paths?: string[]
  readme: string
  selected: Record<string, string>
  onChange: (docs: Record<string, string>) => void
  onReadme?: (value: string) => void
}

function download(name: string, content: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export function Docs({ repo, paths, readme, selected, onChange, onReadme }: Props) {
  const [opened, setOpened] = useState(false)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [moves, setMoves] = useState<string[]>([])
  const [badge, setBadge] = useState(false)
  const [link, setLink] = useState(false)
  const drafts = useMemo(() => missingDocuments(repo, paths ?? []), [repo, paths])
  const suggestions = useMemo(() => suggestMoves(paths ?? []), [paths])
  const license = paths?.find((path) =>
    /^(?:docs\/|\.github\/)?(?:licen[cs]e|copying|unlicense)(?:[.-]|$)/i.test(path),
  )
  const badgeLine = repo.language
    ? '![Language](https://img.shields.io/badge/language-' +
      encodeURIComponent(repo.language.replaceAll('-', '--')) +
      '-635bff)'
    : ''
  const licenseLine = license && /^[a-z\d_./-]+$/i.test(license) ? '[License](' + license + ')' : ''
  const additions = [badge && badgeLine, link && licenseLine]
    .filter((line) => line && !readme.includes(line))
    .join(' ')
  const enhanced = readme.replace(
    /^(# [^\n]*\n)?/,
    (heading) => (heading ? heading + '\n' : '') + additions + '\n\n',
  )

  function select(path: string, value: string | null) {
    const next = { ...selected }
    if (value === null) delete next[path]
    else next[path] = value
    onChange(next)
  }

  return (
    <Card className="mb-1 min-w-0 px-4 text-sm">
      <details onToggle={(event) => setOpened(event.currentTarget.open)}>
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">
          Documentation &amp; cleanup · {Object.keys(selected).length} selected
        </summary>
        {!opened ? null : !paths ? (
          <Muted>
            Waiting for a complete file list. A partial scan cannot safely identify missing files.
          </Muted>
        ) : (
          <div className="mt-2 space-y-4">
            <Muted>
              Open a draft to edit it. Replace placeholders and verify details before selecting files. Use the
              README editor for the main project overview.
            </Muted>
            <div className="divide-y divide-slate-400/20">
              {Object.entries(drafts).map(([path, original]) => {
                const value = selected[path] ?? edits[path] ?? original
                return (
                  <details key={path}>
                    <summary className="cursor-pointer break-all py-3 font-medium">
                      {path}
                      {selected[path] !== undefined && ' ✓'}
                    </summary>
                    <TextArea
                      aria-label={'Edit ' + path}
                      className="h-56 font-mono"
                      value={value}
                      onChange={(event) => {
                        const text = event.target.value
                        setEdits({ ...edits, [path]: text })
                        if (selected[path] !== undefined) select(path, text.trim() ? text : null)
                      }}
                    />
                    <div className="max-h-64 overflow-auto p-2">
                      <Markdown>{value}</Markdown>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                      <label className="flex min-h-11 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selected[path] !== undefined}
                          disabled={!value.trim()}
                          onChange={(event) => select(path, event.target.checked ? value : null)}
                        />
                        Include {path}
                      </label>
                      <Button onClick={() => download(path.split('/').pop()!, value)}>Save file</Button>
                    </div>
                  </details>
                )
              })}
            </div>
            {!license && (
              <details>
                <summary className="cursor-pointer py-2 font-medium">GNU GPL v3 license</summary>
                <p>
                  Strong copyleft carries source distribution obligations. Confirm rights and dependency
                  compatibility first. Add appropriate copyright and license notices to your source.
                </p>
                <pre className="my-2 max-h-56 overflow-auto rounded-lg bg-slate-500/10 p-2 text-xs">
                  {gpl}
                </pre>
                <label className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selected.LICENSE !== undefined}
                    onChange={(event) => select('LICENSE', event.target.checked ? gpl : null)}
                  />
                  I have authority to include GNU GPL v3 as LICENSE
                </label>
              </details>
            )}
            {readme && (badgeLine || licenseLine) && (
              <details>
                <summary className="cursor-pointer py-2 font-medium">README badges &amp; links</summary>
                {badgeLine && (
                  <label className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={badge}
                      onChange={(event) => setBadge(event.target.checked)}
                    />
                    Language badge via Shields.io
                  </label>
                )}
                {licenseLine && (
                  <label className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={link}
                      onChange={(event) => setLink(event.target.checked)}
                    />
                    Link to existing license
                  </label>
                )}
                {additions && (
                  <>
                    <Markdown>{additions}</Markdown>
                    <Button onClick={() => (onReadme ? onReadme(enhanced) : download('README.md', enhanced))}>
                      {onReadme ? 'Add to README draft' : 'Save enhanced README'}
                    </Button>
                  </>
                )}
              </details>
            )}
            <details>
              <summary className="cursor-pointer py-2 font-medium">
                Organize root files · {suggestions.length} suggestions
              </summary>
              <Muted>
                Only standalone guides and notes are suggested. Review the script before running it locally on
                a clean branch. Check links and rebuild before committing.
              </Muted>
              {suggestions.map(({ path, target }) => (
                <label key={path} className="flex min-h-11 items-center gap-2 break-all">
                  <input
                    type="checkbox"
                    checked={moves.includes(path)}
                    onChange={(event) =>
                      setMoves(
                        event.target.checked ? [...moves, path] : moves.filter((item) => item !== path),
                      )
                    }
                  />
                  {path} → {target}
                </label>
              ))}
              {!!moves.length && (
                <>
                  <pre className="my-2 overflow-auto text-xs">{moveScript(moves)}</pre>
                  <Button onClick={() => download('organize.sh', moveScript(moves))}>Save move script</Button>
                </>
              )}
            </details>
          </div>
        )}
      </details>
    </Card>
  )
}
