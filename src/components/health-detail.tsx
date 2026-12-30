import { files, type Report } from '../features/repos/health'
import type { RepoRecord } from '../types/repo'

export function Detail({ repo, report }: { repo: RepoRecord; report: Report }) {
  const url = 'https://github.com/' + repo.fullName
  return (
    <div className="grid gap-4 text-sm [overflow-wrap:anywhere] sm:grid-cols-2">
      <div>
        <h3 className="font-bold">
          {repo.fullName} · {repo.private ? 'Private' : 'Public'}
        </h3>
        <p>{repo.description}</p>
        <p>{repo.topics.join(' · ')}</p>
        <p>
          Created {repo.createdAt?.slice(0, 10) || '—'} · Last push {report.cells['Last push'] || '—'}
        </p>
        <p>
          {report.cells.Stack} · {report.cells.Database || 'DB unknown'} · {report.cells.Deploy}
        </p>
        {report.facts.map((fact, i) => (
          <p key={i}>{fact}</p>
        ))}
        <p>
          GitTidy {repo.score}/100 {repo.isReadmeChecked ? '' : '(provisional)'} · README{' '}
          {repo.isReadmeChecked ? repo.scoreBreakdown.readme : '?'}/35 · Description{' '}
          {repo.scoreBreakdown.description}/20 · Link {repo.scoreBreakdown.homepage}/20 · Topics{' '}
          {repo.scoreBreakdown.topics}/25
        </p>
        <div className="flex flex-wrap gap-3 underline print:hidden">
          {['', '/issues', '/pulls', '/security', '/deployments'].map((path) => (
            <a key={path} href={url + path} target="_blank" rel="noreferrer">
              {path.slice(1) || 'GitHub'}
            </a>
          ))}
          {/^https:\/\//i.test(repo.homepage) && (
            <a href={repo.homepage} target="_blank" rel="noreferrer">
              Homepage
            </a>
          )}
        </div>
      </div>
      <div>
        <h3 className="font-bold">Recommendations</h3>
        <ul className="list-disc pl-4">
          {report.notes.map((note, i) => (
            <li key={i}>{note}</li>
          ))}
        </ul>
        {!report.date && <p>Scan to check files and score health.</p>}
        {report.date && (
          <>
            <p>
              Checked {report.date.slice(0, 10)} · Overall {report.cells.Overall ?? '—'}/100
            </p>
            <p>Found · {files.filter((k) => report.cells[k] === 1).join(', ') || '—'}</p>
            <p>Missing · {files.filter((k) => report.cells[k] === 0).join(', ') || '—'}</p>
          </>
        )}
      </div>
      {[report.health, report.complete].map(
        (list, i) =>
          list.length > 0 && (
            <div key={i}>
              <h3 className="font-bold">
                {i ? 'Completeness' : 'Health'} · {report.cells[i ? 'Complete' : 'Health']}/100
              </h3>
              {list.map((item, j) => (
                <div key={j} className="text-xs">
                  <div className="flex items-center justify-between gap-2 py-1">
                    <span className="flex-1">{item.k}</span>
                    <progress
                      className={item.got < item.max ? 'accent-amber-500' : 'accent-teal-500'}
                      aria-label={item.k}
                      value={item.got}
                      max={item.max || 1}
                    />
                    {item.got}/{item.max}
                  </div>
                  {item.note}
                </div>
              ))}
            </div>
          ),
      )}
    </div>
  )
}
