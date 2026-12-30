import { it, expect, vi } from 'vitest'
import { profileProviders } from './providers.js'
it('binds personal Gemini to the verified account with no fallback to shared providers', () => {
  vi.stubEnv('GITTIDY_GEMINI_42', 'test-only')
  vi.stubEnv('GITTIDY_MODEL_42', 'demo')
  try {
    expect(profileProviders('personal', 42).map((p) => p.models)).toEqual([['demo']])
    expect(() => profileProviders('personal', 43)).toThrow('No personal')
  } finally {
    vi.unstubAllEnvs()
  }
})
