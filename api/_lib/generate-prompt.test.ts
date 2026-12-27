import { describe, expect, it } from 'vitest'
import { __testing } from '../generate.js'

function refine(currentReadmeMd: string) {
  return __testing.buildPrompts({
    repos: [{ name: 'demo' }],
    refinementInput: 'fix the typo',
    currentReadmeMd,
  }).userPrompt
}

describe('refining a README', () => {
  it('sends a long README whole, so its ending is not lost from the result', () => {
    expect(refine(`${'word '.repeat(3000)}LAST SECTION`)).toContain('LAST SECTION')
  })

  it('refuses a README too long to send whole', () => {
    expect(() => refine('x'.repeat(60_001))).toThrow(/too long to refine/i)
  })
})

describe('generating from an existing README', () => {
  it('sends a README of 20,000 characters whole', () => {
    const { userPrompt } = __testing.buildPrompts({
      repos: [{ name: 'demo', existingReadme: `${'word '.repeat(4000)}LAST SECTION` }],
    })
    expect(userPrompt).toContain('LAST SECTION')
  })
})
