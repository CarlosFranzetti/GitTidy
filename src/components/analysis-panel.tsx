import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import type { RepoAnalysis } from '../features/repos/analysis'
import { Button, Muted, Spinner, TextArea } from './ui'

type Props = {
  repoName: string
  description: string
  analysis: RepoAnalysis | null
  isLoading: boolean
  error: string
  answers: Record<string, string>
  onAnswer: (question: string, answer: string) => void
  onClose: () => void
}

const SEVERITY: Record<'serious' | 'fix' | 'nice', { label: string; className: string }> = {
  serious: { label: 'Serious', className: 'bg-rose-100 text-rose-800 dark:bg-rose-400/15 dark:text-rose-200' },
  fix: { label: 'Fix', className: 'bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200' },
  nice: { label: 'Nice to have', className: 'bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300' },
}

/**
 * Full-screen analysis of one repo: what it is made of, what works, what holds
 * it back, and questions whose answers go into every AI draft for it.
 */
export function AnalysisPanel({
  repoName,
  description,
  analysis,
  isLoading,
  error,
  answers,
  onAnswer,
  onClose,
}: Props) {
  const closeRef = useRef<HTMLButtonElement>(null)
  // The parent passes a new function each render; reading it through a ref keeps
  // the effect below from re-running and stealing focus on every keystroke.
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    closeRef.current?.focus()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const facts = analysis?.facts

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="analysis-title"
      className="fixed inset-0 z-50 flex flex-col bg-[var(--app-bg)]"
    >
      <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-white/10">
        <div className="min-w-0 flex-1">
          <h2 id="analysis-title" className="truncate text-base font-semibold">
            Analysis: {repoName}
          </h2>
          <p className="truncate text-xs">
            <Muted>{description || 'No description yet'}</Muted>
          </p>
        </div>
        <Button ref={closeRef} onClick={onClose}>
          Done
        </Button>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex max-w-3xl flex-col gap-4">
          {isLoading ? (
            <p className="flex min-h-11 items-center gap-2 text-sm">
              <Spinner className="h-4 w-4" /> <Muted>Reading the repo's files…</Muted>
            </p>
          ) : error ? (
            <p className="rounded-2xl border border-amber-300 p-3 text-sm dark:border-amber-400/30">
              {error} The questions below still work.
            </p>
          ) : null}

          {facts ? (
            <div className="flex flex-wrap gap-1.5 text-xs">
              <Fact>{facts.files} files</Fact>
              <Fact>{facts.languages.join(', ') || 'No code found'}</Fact>
              <Fact>{facts.testFiles ? `${facts.testFiles} test file${facts.testFiles === 1 ? '' : 's'}` : 'No tests'}</Fact>
              <Fact>{facts.hasCi ? 'CI set up' : 'No CI'}</Fact>
              <Fact>{facts.license ? `License: ${facts.license}` : 'No license'}</Fact>
              <Fact>{facts.docs} docs</Fact>
              {facts.agentDocs.length ? <Fact>Agent docs: {facts.agentDocs.join(', ')}</Fact> : null}
              {facts.isTreeTruncated ? <Fact>Very large repo: only part of it was read</Fact> : null}
            </div>
          ) : null}

          {analysis ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Section title="Holding it back">
                {analysis.problems.length === 0 ? (
                  <p className="text-sm">
                    <Muted>Nothing found.</Muted>
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {analysis.problems.map((problem) => (
                      <li key={problem.text} className="flex items-start gap-2 text-sm">
                        <span
                          className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${SEVERITY[problem.severity].className}`}
                        >
                          {SEVERITY[problem.severity].label}
                        </span>
                        <span className="min-w-0 break-words">{problem.text}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
              <Section title="Working for it">
                {analysis.strengths.length === 0 ? (
                  <p className="text-sm">
                    <Muted>Nothing stands out yet.</Muted>
                  </p>
                ) : (
                  <ul className="list-disc space-y-1 pl-5 text-sm">
                    {analysis.strengths.map((strength) => (
                      <li key={strength}>{strength}</li>
                    ))}
                  </ul>
                )}
              </Section>
            </div>
          ) : null}

          <Section title="Questions for you">
            <p className="text-xs">
              <Muted>Saved on this device as you type, and sent with every AI draft for this repo.</Muted>
            </p>
            <div className="mt-3 space-y-3">
              {(analysis?.questions ?? DEFAULT_QUESTIONS).map((question, index) => (
                <label key={question} className="block">
                  <span className="mb-1.5 block text-sm font-medium">{question}</span>
                  <TextArea
                    id={`analysis-answer-${index}`}
                    rows={2}
                    value={answers[question] ?? ''}
                    onChange={(event) => onAnswer(question, event.target.value)}
                    placeholder="Your answer"
                  />
                </label>
              ))}
            </div>
          </Section>
        </div>
      </div>
    </div>
  )
}

const DEFAULT_QUESTIONS = ['In one sentence, what does it do and who is it for?', 'What part are you proudest of?']

function Fact({ children }: { children: ReactNode }) {
  return <span className="rounded-md bg-slate-950/[0.06] px-2 py-1 dark:bg-white/[0.07]">{children}</span>
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 p-3.5 dark:border-white/10">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  )
}
