import type { AssetKind } from './brand'

export type QueuedAsset = { path: string; label: string; bytes: Uint8Array }

/** Where each image lands in the repo when it rides in the pull request. */
export const ASSET_REPO_PATHS: Record<AssetKind, { path: string; label: string }> = {
  logo: { path: 'docs/brand/logo.png', label: 'Logo' },
  social: { path: 'docs/brand/social-preview.png', label: 'Social preview image' },
  banner: { path: 'docs/banner.png', label: 'README banner' },
  story: { path: 'docs/promo/instagram-story.png', label: 'Instagram story' },
}
