import type { AssetKind } from './brand'

export type QueuedAsset = { path: string; label: string; bytes: Uint8Array; before?: Uint8Array | null }

/** Where each image lands in the repo when it rides in the pull request. */
export const ASSET_REPO_PATHS: Record<AssetKind, { path: string; label: string }> = {
  logo: { path: 'docs/brand/logo.png', label: 'Logo' },
  favicon: { path: 'public/favicon.png', label: 'Favicon' },
  avatar: { path: 'docs/brand/vercel-avatar.png', label: 'Vercel avatar' },
  social: { path: 'docs/brand/social-preview.png', label: 'Social preview image' },
  banner: { path: 'docs/banner.png', label: 'README banner' },
  story: { path: 'docs/promo/instagram-story.png', label: 'Instagram story' },
}

export const ART_KINDS = Object.keys(ASSET_REPO_PATHS) as AssetKind[]

/** Read only the destination path. An API failure must not be reported as an absent file. */
export async function readOriginal(fullName: string, token: string, kind: AssetKind) {
  const { path } = ASSET_REPO_PATHS[kind]
  const response = await fetch(`https://api.github.com/repos/${fullName}/contents/${path}`, {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw+json' },
    cache: 'no-store',
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`Could not check ${path} (${response.status}).`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength > 8_000_000) throw new Error(`${path} exceeds the 8 MB comparison limit.`)
  return bytes
}
