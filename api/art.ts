import type { VercelRequest, VercelResponse } from './_lib/vercel.js'
import { readEnvValue } from './_lib/env.js'
import { HttpError } from './_lib/http.js'
import {
  assertBodyWithinLimit,
  assertSameOrigin,
  assertWithinRateLimit,
  readBearerToken,
  resolveGitHubIdentity,
} from './_lib/guard.js'

/** One paid square illustration, reused locally for the whole set. */
export default async function handler(request: VercelRequest, response: VercelResponse) {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  if (request.method !== 'POST') return response.status(405).json({ error: 'POST required.' })
  try {
    assertSameOrigin(request)
    assertBodyWithinLimit(request)
    const token = readBearerToken(request)
    const key = readEnvValue('GITTIDY_ART_KEY')
    const users = readEnvValue('GITTIDY_ART_USERS')
      ?.toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (!key || !users?.length) {
      throw new HttpError(
        'AI art is off. Set GITTIDY_ART_KEY and GITTIDY_ART_USERS on your server or use the local styles.',
        503,
      )
    }
    const login = (await resolveGitHubIdentity(token)).toLowerCase()
    if (!users.includes(login)) throw new HttpError('This account lacks permission for paid art.', 403)
    const body = request.body as { brief?: unknown }
    if (typeof body?.brief !== 'string' || !body.brief.trim() || body.brief.length > 800) {
      throw new HttpError('Enter up to 800 characters of art direction.', 400)
    }
    assertWithinRateLimit('art:' + login)
    const result = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: readEnvValue('GITTIDY_ART_MODEL') || 'gpt-image-1-mini',
        prompt:
          'Create one distinctive full-color square project icon. Bold silhouette, centered, room for rounded corners. No text or mockups. Creative direction: ' +
          body.brief,
        size: '1024x1024',
        quality: 'medium',
        output_format: 'webp',
        n: 1,
      }),
      signal: AbortSignal.timeout(100_000),
    })
    if (!result.ok)
      throw new HttpError('The image provider declined generation. Check the model, brief and quota.', 502)
    const data = (await result.json()) as { data?: { b64_json?: string }[] }
    const image = data.data?.[0]?.b64_json
    if (!image || image.length > 4_000_000 || !/^[a-zA-Z0-9+/]+=*$/.test(image)) {
      throw new HttpError('The provider did not return a usable image.', 502)
    }
    return response.status(200).json({ image })
  } catch (err) {
    if (err instanceof HttpError) return response.status(err.status).json({ error: err.message })
    return response.status(502).json({ error: 'Could not reach the image service.' })
  }
}
