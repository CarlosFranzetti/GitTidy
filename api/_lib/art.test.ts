import { afterEach, describe, expect, it, vi } from 'vitest'
import handler from '../art.js'
import type { VercelRequest, VercelResponse } from './vercel.js'

function request(token: string) {
  const req = { method: 'POST', headers: { 'x-github-token': token }, body: { brief: 'Deep blue' } }
  const response = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() }
  return handler(req as unknown as VercelRequest, response as unknown as VercelResponse).then(() => response)
}

describe('paid art controls', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('blocks non-members before spending', async () => {
    vi.stubEnv('GITTIDY_ART_KEY', 'test-only')
    vi.stubEnv('GITTIDY_ART_USERS', 'owner')
    const network = vi.fn().mockResolvedValueOnce(Response.json({ login: 'outsider' }))
    vi.stubGlobal('fetch', network)
    expect((await request('art-test-outside')).status).toHaveBeenCalledWith(403)
    expect(network).toHaveBeenCalledTimes(1)
  })

  it('requests one WebP without forwarding the GitHub token', async () => {
    vi.stubEnv('GITTIDY_ART_KEY', 'test-only')
    vi.stubEnv('GITTIDY_ART_USERS', 'owner')
    const network = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ login: 'Owner' }))
      .mockResolvedValueOnce(Response.json({ data: [{ b64_json: 'TXk=' }] }))
    vi.stubGlobal('fetch', network)
    expect((await request('art-test-inside')).json).toHaveBeenCalledWith({ image: 'TXk=' })
    const options = network.mock.calls[1][1]
    expect(JSON.parse(options.body)).toMatchObject({ output_format: 'webp', n: 1 })
    expect(JSON.stringify(options)).not.toContain('art-test-inside')
  })
})
