import { neon } from '@neondatabase/serverless'
import { readEnvValue } from './_lib/env.js'
import { accountId, assertBodyWithinLimit, assertSameOrigin, readBearerToken } from './_lib/guard.js'
import { HttpError } from './_lib/http.js'
import type { VercelRequest, VercelResponse } from './_lib/vercel.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({})
  try {
    assertSameOrigin(req)
    assertBodyWithinLimit(req)
    const url = readEnvValue('DATABASE_URL')
    if (!url) return res.status(503).json({})
    const user = await accountId(readBearerToken(req))
    const sql = neon(url)
    const { rows } = req.body as { rows: { id: number; updatedAt: string; words: number }[] }
    if (!Array.isArray(rows) || rows.length > 1) return res.status(400).json({})
    if (!rows.length) {
      const records =
        await sql`SELECT repo::text as id, revision as "updatedAt", words FROM gittidy_scores WHERE account=${user} LIMIT 5000`
      return res.status(200).json(records.map((row) => ({ ...row, id: Number(row.id) })))
    }
    const { id, updatedAt, words } = rows[0]
    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      !Number.isSafeInteger(words) ||
      words < 0 ||
      words > 10000000 ||
      typeof updatedAt !== 'string' ||
      updatedAt.length > 32 ||
      !Number.isFinite(Date.parse(updatedAt))
    )
      return res.status(400).json({})
    await sql`INSERT INTO gittidy_scores(account,repo,revision,words) VALUES(${user},${id},${updatedAt},${words})
      ON CONFLICT(account,repo) DO UPDATE SET revision=excluded.revision, words=excluded.words
      WHERE gittidy_scores.revision<=excluded.revision`
    return res.status(200).json([])
  } catch (error) {
    return res
      .status(error instanceof HttpError ? error.status : 503)
      .json({ error: 'Score sync unavailable.' })
  }
}
