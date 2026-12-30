import type { VercelRequest, VercelResponse } from './_lib/vercel.js'
import { HttpError, resolveStatus } from './_lib/http.js'
import {
  assertBodyWithinLimit,
  assertSameOrigin,
  assertWithinRateLimit,
  readBearerToken,
  resolveGitHubIdentity,
} from './_lib/guard.js'
import { fetchLinkPreview } from './_lib/link-preview.js'

/**
 * Reports what a chat app would unfurl for a link: title, description, image
 * and icon. The browser cannot read another origin's HTML, so this has to run
 * server-side. It carries the same guards as /api/generate.
 */
export default async function handler(request: VercelRequest, response: VercelResponse) {
  response.setHeader('Content-Type', 'application/json')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')

  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    return response.status(405).json({ error: 'Method not allowed.' })
  }

  try {
    assertSameOrigin(request)
    assertBodyWithinLimit(request)

    const login = await resolveGitHubIdentity(readBearerToken(request))
    // A separate bucket, so checking link previews never eats the generation quota.
    assertWithinRateLimit(`preview:${login}`)

    const body = (typeof request.body === 'string'
      ? JSON.parse(request.body || '{}')
      : (request.body ?? {})) as { url?: unknown }

    return response.status(200).json(await fetchLinkPreview(body.url))
  } catch (error) {
    const message =
      error instanceof HttpError ? error.message : 'Could not read that page.'
    return response.status(resolveStatus(error)).json({ error: message })
  }
}
