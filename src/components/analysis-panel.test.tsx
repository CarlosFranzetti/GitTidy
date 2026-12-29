import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { AnalysisPanel } from './analysis-panel'
import { analyzeRepository } from '../features/repos/analysis'

const analysis = analyzeRepository(
  { description: '', homepage: '', topics: [], readmeWordCount: 0, isFork: false },
  [{ path: '.env', type: 'blob', size: 10 }, { path: 'src/app.ts', type: 'blob', size: 900 }],
  '',
)

function Harness({ onClose = vi.fn() }: { onClose?: () => void }) {
  const [answers, setAnswers] = useState<Record<string, string>>({})
  return (
    <AnalysisPanel
      repoName="demo"
      description=""
      analysis={analysis}
      isLoading={false}
      error=""
      answers={answers}
      onAnswer={(question, answer) => setAnswers((current) => ({ ...current, [question]: answer }))}
      onClose={() => onClose()}
    />
  )
}

describe('AnalysisPanel', () => {
  it('lists serious problems first, with the facts', () => {
    render(<Harness />)
    expect(screen.getByRole('dialog', { name: /analysis: demo/i })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(/Serious.*Committed environment file: \.env/)
    expect(screen.getByText('TypeScript')).toBeInTheDocument()
  })

  it('keeps focus in an answer while typing, even as the parent re-renders', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const box = screen.getByLabelText('In one sentence, what does it do and who is it for?')
    await user.click(box)
    await user.type(box, 'A demo app')
    expect(box).toHaveValue('A demo app')
    expect(box).toHaveFocus()
  })

  it('closes on Escape and on Done', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<Harness onClose={onClose} />)
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
