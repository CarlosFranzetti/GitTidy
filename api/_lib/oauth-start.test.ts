import type { VercelRequest, VercelResponse } from '@vercel/node'
import { afterEach, describe, expect, it, vi } from 'vitest'
import handler from '../github/oauth/start.js'

function start() {
  const redirect = vi.fn()
  const request = { headers: { host: 'app.test', 'x-forwarded-proto': 'https' } }
  const response = { redirect, setHeader: vi.fn() }
  handler(request as unknown as VercelRequest, response as unknown as VercelResponse)
  return String(redirect.mock.calls[0]?.[0])
}

afterEach(() => vi.unstubAllEnvs())

describe('oauth start', () => {
  it('returns to the app with an explanation when the client id is missing', () => {
    vi.stubEnv('GITHUB_CLIENT_ID', '')
    const target = start()
    expect(target.startsWith('/#error=')).toBe(true)
    expect(decodeURIComponent(target)).toContain('GITHUB_CLIENT_ID')
  })

  it('sends a configured deployment to GitHub with its callback', () => {
    vi.stubEnv('GITHUB_CLIENT_ID', 'client-123')
    const target = new URL(start())
    expect(target.origin).toBe('https://github.com')
    expect(target.searchParams.get('client_id')).toBe('client-123')
    expect(target.searchParams.get('redirect_uri')).toBe(
      'https://app.test/api/github/oauth/callback',
    )
  })
})
