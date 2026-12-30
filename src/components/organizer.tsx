import { useState } from 'react'
import {
  archivePlan,
  inventory,
  prepare,
  snapshot,
  type Plan,
  type Snapshot,
} from '../features/docs/organizer'
import { openTidyPullRequest, tidyBranchName } from '../features/github/pull-request'
import { downloadBlob } from '../features/promo/rasterize'
import { moveScript } from '../features/docs/drafts'
import type { RepoRecord } from '../types/repo'
import { Button, Muted } from './ui'
import { ConfirmDialog, type PendingAction } from './confirm-dialog'

export function Organizer({ repo, token }: { repo: RepoRecord; token: string }) {
  const [tree, setTree] = useState<Snapshot>()
  const [selected, setSelected] = useState<string[]>([])
  const [plan, setPlan] = useState<Plan>()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [pr, setPr] = useState('')
  const [confirm, setConfirm] = useState<PendingAction>()
  const { assets, duplicates, moves } = inventory(tree?.entries ?? [])
  const [owner, name] = repo.fullName.split('/')
  async function run(label: string, job: () => Promise<void>) {
    setBusy(label)
    setError('')
    try {
      await job()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not finish the operation.')
    } finally {
      setBusy('')
    }
  }
  function review(p: Plan) {
    setConfirm({
      title: 'Open an organizer PR for ' + repo.fullName + '?',
      items: p.changes.map(
        (c) =>
          (c.path === c.target ? c.path : c.path + ' → ' + c.target) + ' · ' + c.edits.length + ' link edits',
      ),
      note: 'Only these files will change on a new branch. Other GitTidy drafts stay separate. Check external links, HTML and source references before merging.',
      confirmLabel: 'Open pull request',
      run: async () => {
        const result = await openTidyPullRequest({
          owner,
          repo: name,
          token,
          baseBranch: repo.defaultBranch,
          branchName: tidyBranchName(),
          title: 'Organize guides and demo assets',
          body:
            'Review the selected moves and Markdown links. Check external links, HTML and runtime references before merging. Base ' +
            p.base,
          commitMessage: 'Organize documentation and repair Markdown links',
          organizer: p,
          files: p.changes.map((c) => ({
            path: c.target,
            content: c.after,
            createOnly: c.path !== c.target,
          })),
        })
        setPr(result.url)
      },
    })
  }
  return (
    <details className="rounded-xl border border-slate-400/30 px-3 pb-1 [overflow-wrap:anywhere]">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">
        Directory &amp; asset organizer
      </summary>
      <div className="space-y-3 pb-3">
        <p>
          <Muted>
            Find duplicate assets and move selected root guides and demo images into docs/. Originals stay
            available in the review ZIP.
          </Muted>
        </p>
        <Button
          disabled={!!busy}
          onClick={() =>
            void run('Reading file inventory…', async () => {
              setPlan(undefined)
              setSelected([])
              setTree(undefined)
              setPr('')
              setTree(await snapshot(repo.fullName, repo.defaultBranch, token))
            })
          }
        >
          {tree ? 'Rescan files' : 'Scan files & assets'}
        </Button>
        {tree && (
          <>
            <div className="grid grid-cols-3 gap-2 text-xs">
              {[
                [assets.length, 'Assets'],
                [duplicates.length, 'Duplicate groups'],
                [moves.length, 'Moves'],
              ].map(([v, k]) => (
                <div key={k} className="rounded-xl bg-slate-500/10 p-2">
                  <strong className="block text-xl">{v}</strong>
                  {k}
                </div>
              ))}
            </div>
            <details>
              <summary className="cursor-pointer py-2">Asset inventory · {tree.base.slice(0, 8)}</summary>
              <ul className="max-h-56 overflow-auto">
                {assets.map((a) => (
                  <li className="border-b border-slate-400/20 py-2" key={a.path}>
                    {a.path} · {Math.ceil(a.size / 1024)} KB
                  </li>
                ))}
              </ul>
            </details>
            {duplicates.length > 0 && (
              <details>
                <summary className="cursor-pointer py-2">Identical files by Git hash</summary>
                {duplicates.map((group) => (
                  <p key={group[0]} className="mb-2">
                    {group.join(' = ')}
                  </p>
                ))}
                <Muted>Usage unknown. No duplicates are deleted.</Muted>
              </details>
            )}
            {!moves.length && (
              <p>No eligible root guides or demo images. Protected paths and conflicts are skipped.</p>
            )}
            {moves.map((m) => (
              <label key={m.path} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!!busy}
                  checked={selected.includes(m.path)}
                  onChange={(e) => {
                    setPlan(undefined)
                    setError('')
                    setPr('')
                    setSelected(
                      e.target.checked ? [...selected, m.path] : selected.filter((k) => k !== m.path),
                    )
                  }}
                />
                <span>
                  {m.path} → <strong>{m.target}</strong>
                </span>
              </label>
            ))}
            {!!selected.length && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  disabled={!!busy}
                  onClick={() =>
                    void run('Checking Markdown links…', async () => {
                      setPlan(undefined)
                      setPlan(await prepare(tree, selected, repo.fullName, token))
                    })
                  }
                >
                  Preview {selected.length} moves
                </Button>
                {selected.every((p) => /\.md$/i.test(p)) && (
                  <Button onClick={() => downloadBlob(new Blob([moveScript(selected)]), 'organize.sh')}>
                    Move script only (no link edits)
                  </Button>
                )}
              </div>
            )}
          </>
        )}
        {plan && (
          <>
            <p className="font-semibold">
              {plan.changes.length} files · {plan.changes.reduce((n, c) => n + c.edits.length, 0)} Markdown
              link edits
            </p>
            {plan.changes.map((c) => (
              <div key={c.path} className="rounded-lg bg-slate-500/10 p-2">
                <strong>
                  {c.path}
                  {c.target !== c.path ? ' → ' + c.target : ''}
                </strong>
                {c.edits.map((e) => (
                  <div className="mt-2 font-mono text-xs" key={e.start}>
                    Line {e.line}
                    <del className="block text-rose-700 dark:text-rose-300">− {e.old}</del>
                    <ins className="block text-teal-700 dark:text-teal-300">+ {e.next}</ins>
                  </div>
                ))}
              </div>
            ))}
            <p>
              Check HTML, code, external references and dynamic URLs manually. Only local Markdown links in
              .md files are rewritten. Merge these moves separately from other drafts.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={!!busy}
                onClick={() =>
                  downloadBlob(
                    new Blob([archivePlan(plan)], { type: 'application/zip' }),
                    repo.name + '-organizer.zip',
                  )
                }
              >
                Save before &amp; after ZIP
              </Button>
              {pr ? (
                <a href={pr} className="underline" target="_blank" rel="noreferrer">
                  View pull request
                </a>
              ) : (
                <Button disabled={!!busy || repo.isArchived} onClick={() => review(plan)}>
                  Review organizer PR
                </Button>
              )}
            </div>
          </>
        )}
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert">{error}</p>}
        {confirm && (
          <ConfirmDialog
            action={confirm}
            isWriting={!!busy}
            onCancel={() => setConfirm(undefined)}
            onConfirm={() =>
              void run('Opening pull request…', async () => {
                try {
                  await confirm.run()
                } finally {
                  setConfirm(undefined)
                }
              })
            }
          />
        )}
      </div>
    </details>
  )
}
