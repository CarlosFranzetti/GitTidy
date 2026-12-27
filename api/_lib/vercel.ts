import type { IncomingMessage, ServerResponse } from 'node:http'

/**
 * Request and response shapes for Vercel Node functions.
 *
 * These mirror the types `@vercel/node` exports. That package was only ever
 * imported for these two types, and it pulls in a builder toolchain (undici,
 * tar, path-to-regexp, ajv) that carried every remaining `npm audit` finding.
 * Vercel supplies the real runtime at deploy time, so nothing here runs.
 */
export type VercelRequest = IncomingMessage & {
  query: Record<string, string | string[]>
  cookies: Record<string, string>
  body: unknown
}

export type VercelResponse = ServerResponse & {
  send: (body: unknown) => VercelResponse
  json: (jsonBody: unknown) => VercelResponse
  status: (statusCode: number) => VercelResponse
  redirect: (statusOrUrl: string | number, url?: string) => VercelResponse
}
