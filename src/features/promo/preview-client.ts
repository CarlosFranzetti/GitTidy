export type LinkPreview = {
  /** Final URL after redirects. */
  url: string
  title: string
  description: string
  /** Absolute https URL of the og:image, or '' when the page sets none. */
  image: string
  icon: string
}

export class PreviewError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'PreviewError'
    this.status = status
  }
}

/** Asks the server what a chat app would show for this link. */
export async function fetchLinkPreview(
  url: string,
  options: { token: string; signal?: AbortSignal },
): Promise<LinkPreview> {
  let response: Response

  try {
    response = await fetch('/api/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GitHub-Token': options.token },
      body: JSON.stringify({ url }),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new PreviewError('Could not reach the preview service.', 0)
  }

  const payload = (await response.json().catch(() => ({}))) as Partial<LinkPreview> & {
    error?: string
  }

  if (!response.ok) {
    throw new PreviewError(payload.error || 'Could not read that page.', response.status)
  }

  return {
    url: payload.url ?? url,
    title: payload.title ?? '',
    description: payload.description ?? '',
    image: payload.image ?? '',
    icon: payload.icon ?? '',
  }
}
