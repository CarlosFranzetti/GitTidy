import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ActionBar } from './action-bar'
import { Button, Card, Muted, Spinner, TextArea, TextField } from './ui'
import {
  ACCENTS,
  assetFileName,
  buildAssetSvg,
  TEMPLATES,
  type AssetKind,
  type BrandRepo,
  type BrandStyle,
  type BrandTemplate,
} from '../features/promo/brand'
import { fetchLinkPreview, type LinkPreview } from '../features/promo/preview-client'
import { downloadBlob, imageToPng, svgToDataUrl } from '../features/promo/rasterize'
import { draftRedditPost, suggestSubreddits } from '../features/promo/subreddits'
import { buildTidyPack } from '../features/tidy/pack'
import { createZip } from '../lib/zip'
import { ART_KINDS, readOriginal, ASSET_REPO_PATHS, type QueuedAsset } from '../features/promo/asset-paths'
import { copyText } from '../lib/clipboard'
import type { ToastTone } from './toast'

type Tab = 'links' | 'images' | 'story' | 'reddit'

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'links', label: 'Links' },
  { id: 'images', label: 'Images' },
  { id: 'story', label: 'Story' },
  { id: 'reddit', label: 'Reddit' },
]

const TEMPLATE_LABELS: Record<BrandTemplate, string> = {
  bloom: 'Bloom',
  wave: 'Wave',
  peak: 'Peak',
  ribbon: 'Ribbon',
  sunrise: 'Sunrise',
  type: 'Type',
}

type SitePreview =
  | { state: 'none' }
  | { state: 'loading' }
  | { state: 'ready'; preview: LinkPreview }
  | { state: 'error'; message: string }

type Props = {
  repo: BrandRepo & { private: boolean }
  token: string
  style: BrandStyle
  onStyleChange: (style: BrandStyle) => void
  onBack: () => void
  notify: (message: string, tone?: ToastTone) => void
  /** Adds an image to the Apply step's pull request. Never writes by itself. */
  onQueueAsset?: (asset: QueuedAsset) => void
  queuedPaths?: string[]
}

/**
 * Step four: everything a repo needs once it is tidy and ready to be shared.
 *
 * Nothing here writes to GitHub. The social preview cannot be set through the
 * public API at all, so every asset is a download plus the exact place to put
 * it, which keeps this step outside the confirmation-before-write rule.
 */
export function PromoteStep({
  repo,
  token,
  style,
  onStyleChange,
  onBack,
  notify,
  onQueueAsset,
  queuedPaths = [],
}: Props) {
  const [tab, setTab] = useState<Tab>('links')
  const [subredditIndex, setSubredditIndex] = useState(0)
  const [custom, setCustom] = useState<Partial<Record<AssetKind, string>>>({})
  const [illustration, setIllustration] = useState('')
  const [brief, setBrief] = useState('')
  const [working, setWorking] = useState('')
  const [motion, setMotion] = useState(false)
  const [originals, setOriginals] = useState<Partial<Record<AssetKind, string | null>>>({})
  const [site, setSite] = useState<SitePreview>(repo.homepage ? { state: 'loading' } : { state: 'none' })

  async function run(label: string, action: () => Promise<void>) {
    if (working) return
    setWorking(label)
    try {
      await action()
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not prepare artwork.')
    } finally {
      setWorking('')
    }
  }

  async function generate() {
    const result = await fetch('/api/art', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-GitHub-Token': token },
      body: JSON.stringify({ brief }),
    })
    const payload = await result.json().catch(() => ({}))
    if (!result.ok || !payload.image)
      throw new Error(payload.error || 'AI art is unavailable on this server.')
    setIllustration('data:image/webp;base64,' + payload.image)
    notify('New illustration applied to every generated asset. Personal uploads stay in place.', 'success')
  }

  useEffect(() => {
    if (!repo.homepage) return

    const controller = new AbortController()
    fetchLinkPreview(repo.homepage, { token, signal: controller.signal })
      .then((preview) => setSite({ state: 'ready', preview }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        setSite({
          state: 'error',
          message: error instanceof Error ? error.message : 'Could not read that page.',
        })
      })

    return () => controller.abort()
  }, [repo.homepage, token])

  const svgs = useMemo(
    () => ({
      avatar: buildAssetSvg('avatar', repo, style, illustration),
      favicon: buildAssetSvg('favicon', repo, style, illustration),
      logo: buildAssetSvg('logo', repo, style, illustration),
      social: buildAssetSvg('social', repo, style, illustration),
      banner: buildAssetSvg('banner', repo, style, illustration),
      story: buildAssetSvg('story', repo, style, illustration),
    }),
    [repo, style, illustration],
  )

  const subreddits = useMemo(() => suggestSubreddits(repo), [repo])
  const subreddit = subreddits[Math.min(subredditIndex, subreddits.length - 1)]
  const post = useMemo(
    () => draftRedditPost(repo, subreddit.name, style.tagline),
    [repo, subreddit.name, style.tagline],
  )

  const sourceOf = (kind: AssetKind) => custom[kind] ?? svgToDataUrl(svgs[kind])
  const png = (kind: AssetKind) => imageToPng(sourceOf(kind), kind)
  const storySvg = buildAssetSvg('story', repo, style, illustration, true)

  function save(kind: AssetKind) {
    return run('Saving image…', async () => {
      downloadBlob(await png(kind), assetFileName(kind, repo))
    })
  }

  async function original(kind: AssetKind) {
    const bytes = await readOriginal(repo.fullName, token, kind)
    const source = bytes ? await dataUrl(new Blob([bytes], { type: 'image/png' })) : null
    setOriginals((current) => ({ ...current, [kind]: source }))
    return bytes
  }

  function prepare(kinds: AssetKind[], zip = false) {
    return run('Checking original files…', async () => {
      const assets: QueuedAsset[] = []
      for (const kind of kinds) {
        const before = await original(kind)
        const bytes = new Uint8Array(await (await png(kind)).arrayBuffer())
        assets.push({ ...ASSET_REPO_PATHS[kind], bytes, before })
      }
      if (zip) {
        const entries = buildTidyPack(
          repo.fullName,
          assets.map((asset) => ({
            kind: 'file',
            label: asset.label,
            path: asset.path,
            before: asset.before ?? null,
            after: asset.bytes,
          })),
        )
        if (motion && !custom.story)
          entries.push({ path: 'animated-story.svg', data: new TextEncoder().encode(storySvg) })
        downloadBlob(new Blob([createZip(entries)], { type: 'application/zip' }), repo.name + '-art.zip')
      } else {
        assets.forEach((asset) => onQueueAsset?.(asset))
        notify('Artwork queued. Review it in Apply before sending.', 'success')
      }
    })
  }

  function upload(kind: AssetKind, file: File | undefined) {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 8_000_000) {
      notify('Pick a PNG, JPEG or WebP up to 8 MB.')
      return
    }
    void run('Preparing image…', async () => {
      const source = await dataUrl(file)
      await imageToPng(source, kind)
      setCustom((current) => ({ ...current, [kind]: source }))
    })
  }

  function clearUpload(kind: AssetKind) {
    setCustom((current) => ({ ...current, [kind]: undefined }))
  }

  async function copy(value: string, label: string) {
    try {
      await copyText(value)
      notify(`${label} copied.`, 'success')
    } catch {
      notify('Could not access the clipboard. Select the text and copy it by hand.')
    }
  }

  const slotControls = (kind: AssetKind) => (
    <fieldset disabled={!!working} className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() =>
            void run('Checking original…', async () => {
              await original(kind)
            })
          }
        >
          Compare A/B
        </Button>
        <code className="break-all text-xs">{ASSET_REPO_PATHS[kind].path}</code>
      </div>
      {originals[kind] === null && <Note>No image found at this path.</Note>}
      {originals[kind] && (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <figure>
            A · Current
            <img className="h-32 w-full object-contain" src={originals[kind]} alt="Current file" />
          </figure>
          <figure>
            B · Proposed
            <img className="h-32 w-full object-contain" src={sourceOf(kind)} alt="Proposed file" />
          </figure>
        </div>
      )}
      <SlotControls
        hasCustom={Boolean(custom[kind])}
        onUpload={(file) => upload(kind, file)}
        onClear={() => clearUpload(kind)}
        onSave={() => void save(kind)}
        onQueue={onQueueAsset ? () => void prepare([kind]) : undefined}
        isQueued={queuedPaths.includes(ASSET_REPO_PATHS[kind].path)}
      />
    </fieldset>
  )

  const repoUrl = `https://github.com/${repo.fullName}`
  const storyLink = repo.homepage || repoUrl
  const caption = [
    `${style.title || repo.name}${style.tagline ? `: ${style.tagline}` : ''}`,
    '',
    storyLink,
    '',
    hashtags(repo),
  ].join('\n')

  return (
    <div className="animate-rise flex flex-1 flex-col">
      <Card className="flex-1 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Get it seen</h2>
          {repo.private === false ? (
            <a
              className="text-sm font-medium underline"
              href={`/share.html#${new URLSearchParams({ repo: repo.fullName, description: style.tagline || repo.description || '' })}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open posting queue
            </a>
          ) : null}
          <div
            role="tablist"
            aria-label="Promotion assets"
            className="inline-flex flex-wrap max-w-full rounded-xl bg-slate-950/[0.06] p-0.5 dark:bg-white/[0.07]"
          >
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                onClick={() => setTab(item.id)}
                className={`min-h-11 rounded-[10px] px-3 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                  tab === item.id
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-white/15 dark:text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-sm">
          <Muted>
            Nothing on this step is written to GitHub. Save locally or queue files for review in Apply.
          </Muted>
        </p>

        {tab !== 'reddit' ? <StyleControls style={style} onChange={onStyleChange} /> : null}

        {tab !== 'reddit' && (
          <>
            <details className="mt-3 rounded-2xl border border-slate-200 p-3 dark:border-white/10">
              <summary className="cursor-pointer text-sm font-medium">
                Create a custom illustration with AI
              </summary>
              <div className="mt-3 space-y-2">
                <Note>
                  Only this brief goes to OpenAI. Leave out secrets. One paid image is reused across all six
                  designs. Requires server access. Save or queue before leaving this step.
                </Note>
                <TextArea
                  aria-label="Art direction"
                  placeholder="A luminous paper crane over deep indigo water, bold cut-paper shapes"
                  value={brief}
                  onChange={(e) => setBrief(e.target.value)}
                  maxLength={800}
                  rows={2}
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={!brief.trim() || !!working}
                    onClick={() => void run('Creating illustration…', generate)}
                  >
                    Generate illustration
                  </Button>
                  {illustration && (
                    <Button onClick={() => setIllustration('')}>Return to local artwork</Button>
                  )}
                </div>
              </div>
            </details>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button disabled={!!working} onClick={() => void prepare(ART_KINDS, true)}>
                ZIP all art · old + new
              </Button>
              {onQueueAsset && (
                <Button disabled={!!working} onClick={() => void prepare(ART_KINDS)}>
                  Queue all six for review
                </Button>
              )}
              {working && (
                <span role="status" className="text-sm">
                  {working}
                </span>
              )}
            </div>
            <Note>
              Comparison and ZIP use the exact file paths shown below on the default branch. Requeue after
              editing.
            </Note>
          </>
        )}
        {tab === 'links' ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Section title="When you send the repo link">
              {repo.private ? (
                <Note>
                  Private repos show no preview to people without access, so there is nothing to display here.
                </Note>
              ) : (
                <LinkCard
                  image={`https://opengraph.githubassets.com/1/${repo.fullName}`}
                  title={`GitHub - ${repo.fullName}${repo.description ? `: ${repo.description}` : ''}`}
                  host="github.com"
                  caption="Sent today, unless you uploaded a custom image in the repo settings"
                />
              )}
              <LinkCard
                image={sourceOf('social')}
                title={`GitHub - ${repo.fullName}${repo.description ? `: ${repo.description}` : ''}`}
                host="github.com"
                caption={custom.social ? 'With your image' : 'With the generated card'}
              />
              {slotControls('social')}
              <Note>
                GitHub has no API for the social preview. Save the image, then upload it under Settings →
                Social preview (1280×640).{' '}
                <a
                  className="font-medium text-violet-700 underline dark:text-violet-300"
                  href={`${repoUrl}/settings`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open repo settings
                </a>
              </Note>
            </Section>

            <Section title="When you send the live link">
              <SiteCard site={site} homepage={repo.homepage} />
              {site.state === 'ready' && !site.preview.image ? (
                <>
                  <Note>
                    Save the generated card into the project&apos;s public folder as og-image.png, add these
                    tags to the page head, and redeploy.
                  </Note>
                  <Snippet
                    value={ogTags(style, site.preview.url)}
                    onCopy={(value) => void copy(value, 'Meta tags')}
                  />
                </>
              ) : null}
            </Section>
          </div>
        ) : null}

        {tab === 'images' ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Section title="Logo and project icon">
              <div className="grid place-items-center rounded-xl bg-slate-950/[0.04] p-4 dark:bg-white/[0.05]">
                <img
                  src={sourceOf('logo')}
                  alt={`${repo.name} logo`}
                  className="h-32 w-32 rounded-3xl object-contain"
                />
              </div>
              {slotControls('logo')}
              <Snippet
                value={
                  '<link rel="icon" type="image/png" href="/favicon.png">\n<link rel="apple-touch-icon" href="/favicon.png">'
                }
                onCopy={(value) => void copy(value, 'Icon tags')}
              />
            </Section>

            {(['favicon', 'avatar'] as const).map((kind) => (
              <Section
                key={kind}
                title={kind === 'avatar' ? 'Vercel avatar · 512 × 512' : 'Favicon · 64 × 64'}
              >
                <img
                  src={sourceOf(kind)}
                  alt={ASSET_REPO_PATHS[kind].label}
                  className={kind === 'avatar' ? 'mx-auto size-32 rounded-full' : 'mx-auto size-16'}
                />
                {slotControls(kind)}
                <Note>
                  {kind === 'avatar'
                    ? 'Save the PNG and upload it in Vercel project settings. A commit alone will not change the avatar.'
                    : 'Use the icon tag above if your site serves files from public/.'}
                </Note>
              </Section>
            ))}
            <Section title="README banner">
              <div className="rounded-xl border border-slate-200 p-3 dark:border-white/10">
                <img
                  src={sourceOf('banner')}
                  alt={`${repo.name} README banner`}
                  className="w-full rounded-md"
                />
                <div className="mt-3 space-y-2" aria-hidden="true">
                  <div className="h-3 w-2/5 rounded bg-slate-950/10 dark:bg-white/10" />
                  <div className="h-2 rounded bg-slate-950/10 dark:bg-white/10" />
                  <div className="h-2 w-4/5 rounded bg-slate-950/10 dark:bg-white/10" />
                </div>
              </div>
              {slotControls('banner')}
              <Note>Commit the image as docs/banner.png, then make this the first line of the README.</Note>
              <Snippet
                value={`<p align="center"><img src="docs/banner.png" alt="${attr(style.title || repo.name)}" width="100%"></p>`}
                onCopy={(value) => void copy(value, 'README line')}
              />
            </Section>
          </div>
        ) : null}

        {tab === 'story' ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Section title="Instagram story, 1080×1920">
              <div className="grid place-items-center rounded-xl bg-slate-950/[0.04] p-4 dark:bg-white/[0.05]">
                <img
                  src={motion && !custom.story ? svgToDataUrl(storySvg) : sourceOf('story')}
                  alt={`${repo.name} Instagram story`}
                  className="aspect-[9/16] w-44 rounded-2xl object-cover ring-4 ring-slate-900 dark:ring-white/20"
                />
              </div>
              {!custom.story && (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <label>
                    <input type="checkbox" checked={motion} onChange={(e) => setMotion(e.target.checked)} />{' '}
                    Animate background
                  </label>
                  {motion && (
                    <Button
                      onClick={() =>
                        downloadBlob(new Blob([storySvg], { type: 'image/svg+xml' }), 'animated-story.svg')
                      }
                    >
                      Save animated SVG
                    </Button>
                  )}
                </div>
              )}
              {slotControls('story')}
              {motion && !custom.story && (
                <Note>
                  Animation plays in browsers. Image and pull request use a static PNG for Instagram.
                </Note>
              )}
              <Note>
                The address pill is only a picture. In Instagram, add a Link sticker and place it over the
                pill so people can tap through.
              </Note>
            </Section>
            <Section title="Caption">
              <TextArea
                key={caption}
                defaultValue={caption}
                rows={7}
                id="promote-caption"
                aria-label="Story caption"
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() =>
                    void copy(
                      (document.getElementById('promote-caption') as HTMLTextAreaElement | null)?.value ??
                        caption,
                      'Caption',
                    )
                  }
                >
                  Copy caption
                </Button>
                <Button onClick={() => void copy(storyLink, 'Link')}>Copy link</Button>
              </div>
            </Section>
          </div>
        ) : null}

        {tab === 'reddit' ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Section title="Where to post">
              <div className="space-y-2">
                {subreddits.map((item, index) => (
                  <button
                    key={item.name}
                    type="button"
                    aria-pressed={index === subredditIndex}
                    onClick={() => setSubredditIndex(index)}
                    className={`block min-h-11 w-full rounded-xl border px-3 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 ${
                      index === subredditIndex
                        ? 'border-violet-400 bg-violet-50/60 dark:border-violet-400/50 dark:bg-violet-400/[0.07]'
                        : 'border-slate-200 dark:border-white/10'
                    }`}
                  >
                    <span className="block text-sm font-semibold">r/{item.name}</span>
                    <span className="block text-xs">
                      <Muted>{item.why}</Muted>
                    </span>
                    {item.caution ? (
                      <span className="block text-xs text-amber-700 dark:text-amber-300">{item.caution}</span>
                    ) : null}
                  </button>
                ))}
              </div>
              <Note>
                These are suggestions from a built-in list, not a live check. Open the subreddit and read its
                rules before posting, and post to one at a time.
              </Note>
            </Section>

            <Section title={`Draft for r/${subreddit.name}`}>
              <TextField
                key={post.title}
                defaultValue={post.title}
                maxLength={300}
                id="promote-title"
                aria-label="Post title"
              />
              <TextArea
                key={post.body}
                defaultValue={post.body}
                rows={12}
                id="promote-body"
                aria-label="Post body"
              />
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void copy(fieldValue('promote-title', post.title), 'Title')}>
                  Copy title
                </Button>
                <Button onClick={() => void copy(fieldValue('promote-body', post.body), 'Body')}>
                  Copy body
                </Button>
                <a
                  className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 px-4 text-sm font-medium hover:bg-slate-50 dark:border-white/12 dark:hover:bg-white/[0.1]"
                  href={`https://www.reddit.com/r/${subreddit.name}/submit`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open r/{subreddit.name}
                </a>
              </div>
              <Note>Fill in the [brackets] in your own words before posting.</Note>
            </Section>
          </div>
        ) : null}
      </Card>

      <ActionBar>
        <Button onClick={onBack} className="shrink-0">
          ← Back
        </Button>
        {tab === 'reddit' ? (
          <Button
            variant="primary"
            className="flex-1"
            onClick={() => void copy(fieldValue('promote-body', post.body), 'Body')}
          >
            Copy post
          </Button>
        ) : (
          <Button
            variant="primary"
            className="flex-1"
            onClick={() => void save(tab === 'links' ? 'social' : tab === 'story' ? 'story' : 'banner')}
          >
            {tab === 'links' ? 'Save link preview' : tab === 'story' ? 'Save story' : 'Save banner'}
          </Button>
        )}
      </ActionBar>
    </div>
  )
}

function fieldValue(id: string, fallback: string): string {
  const element = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null
  return element?.value ?? fallback
}

function attr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
}

function ogTags(style: BrandStyle, pageUrl: string): string {
  const origin = pageUrl.replace(/\/+$/, '')
  return [
    `<meta property="og:title" content="${attr(style.title)}">`,
    `<meta property="og:description" content="${attr(style.tagline)}">`,
    `<meta property="og:image" content="${origin}/og-image.png">`,
    '<meta name="twitter:card" content="summary_large_image">',
  ].join('\n')
}

function hashtags(repo: BrandRepo): string {
  const own = repo.topics.filter((topic) => /^[a-z0-9]+$/.test(topic)).slice(0, 5)
  return [...new Set([...own, 'buildinpublic', 'opensource'])].map((tag) => `#${tag}`).join(' ')
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 space-y-3 rounded-2xl border border-slate-200 p-3 dark:border-white/10">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  )
}

function Note({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-5 text-slate-600 dark:text-slate-400">{children}</p>
}

function Snippet({ value, onCopy }: { value: string; onCopy: (value: string) => void }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <pre className="min-w-0 flex-1 overflow-x-auto rounded-xl bg-slate-950/[0.05] p-3 text-xs leading-5 dark:bg-white/[0.06]">
        {value}
      </pre>
      <Button onClick={() => onCopy(value)} className="shrink-0">
        Copy
      </Button>
    </div>
  )
}

/** A link as a chat app unfurls it: image on top, title and host beneath. */
function LinkCard({
  image,
  title,
  host,
  caption,
}: {
  image: string
  title: string
  host: string
  caption: string
}) {
  return (
    <figure className="space-y-1.5">
      <div className="mx-auto w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.06]">
        <img src={image} alt="" className="aspect-[1.91/1] w-full object-cover" loading="lazy" />
        <div className="px-3 py-2">
          <p className="line-clamp-2 text-sm font-semibold">{title}</p>
          <p className="text-xs">
            <Muted>{host}</Muted>
          </p>
        </div>
      </div>
      <figcaption className="text-center text-xs">
        <Muted>{caption}</Muted>
      </figcaption>
    </figure>
  )
}

function SiteCard({ site, homepage }: { site: SitePreview; homepage: string }) {
  if (site.state === 'none') {
    return (
      <Note>
        This repo has no homepage link. Add one on the Apply step, then come back to see what it sends.
      </Note>
    )
  }

  if (site.state === 'loading') {
    return (
      <p className="flex min-h-11 items-center gap-2 text-sm">
        <Spinner className="h-4 w-4" /> <Muted>Reading {hostOf(homepage)}…</Muted>
      </p>
    )
  }

  if (site.state === 'error') {
    return (
      <>
        <BareLink url={homepage} />
        <Note>
          {site.message} A chat app shows a bare link like this, and anyone who taps it may hit an error page.
          Check the deployment, or fix the homepage link.
        </Note>
      </>
    )
  }

  const { preview } = site

  if (!preview.image) {
    return (
      <>
        <BareLink url={homepage} />
        <Note>The page sets no preview image, so a chat app shows only the bare link.</Note>
      </>
    )
  }

  return (
    <LinkCard
      image={preview.image}
      title={preview.title || hostOf(preview.url)}
      host={hostOf(preview.url)}
      caption="Sent today"
    />
  )
}

function BareLink({ url }: { url: string }) {
  return (
    <p className="mx-auto w-fit max-w-full break-all rounded-2xl bg-violet-600 px-3 py-2 text-sm text-white underline">
      {url}
    </p>
  )
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function SlotControls({
  hasCustom,
  onUpload,
  onClear,
  onSave,
  onQueue,
  isQueued,
}: {
  hasCustom: boolean
  onUpload: (file: File | undefined) => void
  onClear: () => void
  onSave: () => void
  onQueue?: () => void
  isQueued?: boolean
}) {
  const input = useRef<HTMLInputElement>(null)

  return (
    <div className="flex flex-wrap gap-2">
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          onUpload(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      <Button onClick={() => input.current?.click()}>{hasCustom ? 'Replace' : 'Use my own'}</Button>
      {hasCustom ? <Button onClick={onClear}>Use generated</Button> : null}
      <Button onClick={onSave}>Save image</Button>
      {onQueue ? (
        <Button onClick={onQueue} aria-pressed={isQueued}>
          {isQueued ? 'Update in pull request' : 'Add to pull request'}
        </Button>
      ) : null}
    </div>
  )
}

function StyleControls({ style, onChange }: { style: BrandStyle; onChange: (style: BrandStyle) => void }) {
  return (
    <details className="mt-3 rounded-2xl bg-slate-950/[0.04] p-3 dark:bg-white/[0.05]">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
        Style for this repo
      </summary>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Visual theme">
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATES.map((template) => (
              <Button
                key={template}
                aria-pressed={style.template === template}
                variant={style.template === template ? 'primary' : 'secondary'}
                onClick={() => onChange({ ...style, template })}
              >
                {TEMPLATE_LABELS[template]}
              </Button>
            ))}
          </div>
        </Field>
        <Field label="Accent">
          <div className="flex flex-wrap items-center gap-1">
            {ACCENTS.map((accent) => (
              <button
                key={accent}
                type="button"
                aria-label={`Accent ${accent}`}
                aria-pressed={style.accent === accent}
                onClick={() => onChange({ ...style, accent })}
                className="grid h-11 w-9 place-items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
              >
                <span
                  className={`h-7 w-7 rounded-full ring-2 ring-offset-2 ring-offset-[var(--app-bg)] ${
                    style.accent === accent ? 'ring-slate-900 dark:ring-white' : 'ring-transparent'
                  }`}
                  style={{ backgroundColor: accent }}
                />
              </button>
            ))}
            <input
              type="color"
              aria-label="Custom accent colour"
              value={style.accent}
              onChange={(event) => onChange({ ...style, accent: event.target.value })}
              className="h-11 w-11 rounded-lg border border-slate-300 bg-transparent dark:border-white/12"
            />
          </div>
        </Field>
        <Field label="Background">
          <div className="flex gap-1.5">
            <Button
              aria-pressed={style.isDark}
              variant={style.isDark ? 'primary' : 'secondary'}
              onClick={() => onChange({ ...style, isDark: true })}
            >
              Dark
            </Button>
            <Button
              aria-pressed={!style.isDark}
              variant={style.isDark ? 'secondary' : 'primary'}
              onClick={() => onChange({ ...style, isDark: false })}
            >
              Light
            </Button>
          </div>
        </Field>
        {style.template === 'type' && (
          <Field label="Letters on the logo">
            <TextField
              value={style.glyph}
              maxLength={3}
              aria-label="Letters on the logo"
              onChange={(event) => onChange({ ...style, glyph: event.target.value })}
            />
          </Field>
        )}
        <Field label="Name on cards">
          <TextField
            value={style.title}
            maxLength={40}
            aria-label="Name on cards"
            onChange={(event) => onChange({ ...style, title: event.target.value })}
          />
        </Field>
        <Field label="Tagline">
          <TextArea
            value={style.tagline}
            maxLength={160}
            rows={2}
            aria-label="Tagline"
            onChange={(event) => onChange({ ...style, tagline: event.target.value })}
          />
        </Field>
      </div>
    </details>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-xs font-semibold">{label}</p>
      {children}
    </div>
  )
}

function dataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Could not read the image.'))
    reader.readAsDataURL(file)
  })
}
