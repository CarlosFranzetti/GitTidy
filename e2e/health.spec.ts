import { expect, test } from '@playwright/test'
import { mockBackend, signIn } from './fixtures'

test('scan, print, restore scores and export a missing file without AI', async ({ page }) => {
  await mockBackend(page)
  await signIn(page)
  await page.addInitScript(() => {
    window.print = () => {
      document.body.dataset.printed = String(document.querySelectorAll('.health-print article').length)
    }
  })
  await page.goto('/')
  await page.getByText('Scan, import & print').click()
  await page.getByRole('button', { name: /Scan files/ }).click()
  await expect(page.getByText('Scanned 3 repos.')).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: 'Print with README' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-printed', '3')
  await page.reload()
  await page.getByRole('button', { name: 'Health matrix' }).click()
  if ((page.viewportSize()?.width ?? 1024) < 640) {
    await page.getByText(/Columns \(3\) · Phone/).click()
    await page.getByLabel('Logo', { exact: true }).check()
  }
  await expect(page.getByLabel('Missing', { exact: true }).first()).toBeAttached()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThan(3)
  await page
    .getByRole('button', { name: /gittidy/i })
    .first()
    .click()
  await page.getByText(/Documentation & cleanup/).click()
  await page.locator('summary').filter({ hasText: 'CONTRIBUTING.md' }).click()
  await page.getByLabel('Include CONTRIBUTING.md').check()
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download TidyPack' }).click()
  expect((await download).suggestedFilename()).toMatch(/TidyPack.zip/)
  await expect(page.getByText('Straight to the default branch')).toHaveCount(0)
})

test('snapshot remains local across review and six art files can be exported', async ({ page }) => {
  await mockBackend(page)
  await signIn(page)
  await page.route('https://api.github.com/repos/**/contents/**', (route) =>
    route.fulfill({ status: 404, json: {} }),
  )
  await page.goto('/')
  await page.getByText('Scan, import & print').click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'data.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        owner: 'octocat',
        repos: [
          {
            name: 'gittidy',
            overall: 87,
            health_score: 80,
            complete_score: 94,
            vercel: { prod: { state: 'READY' } },
          },
        ],
      }),
    ),
  })
  if ((page.viewportSize()?.width ?? 1024) < 640 && !(await page.getByText('Vercel READY').count())) {
    await page.getByText(/Columns \(3\) · Phone/).click()
    await page.getByLabel('Deploy', { exact: true }).check()
  }
  await expect(page.getByText('Vercel READY')).toBeVisible()
  await page
    .getByRole('button', { name: /gittidy/i })
    .first()
    .click()
  await page.getByRole('button', { name: 'Promote', exact: true }).click()
  await page.getByRole('button', { name: /Queue all six/ }).click()
  await expect(page.getByRole('button', { name: 'Apply', exact: true })).toBeEnabled({ timeout: 20000 })
  await page.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(page.getByRole('button', { name: /Remove / })).toHaveCount(6)
  const zip = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download TidyPack' }).click()
  const bytes = await (await import('node:fs/promises')).readFile(await (await zip).path())
  for (const path of [
    'public/favicon.png',
    'docs/brand/vercel-avatar.png',
    'docs/promo/instagram-story.png',
    'docs/brand/logo.png',
    'docs/banner.png',
    'docs/brand/social-preview.png',
  ])
    expect(bytes.includes('after/' + path)).toBe(true)
  await page.getByRole('button', { name: 'Repos', exact: true }).click()
  await expect(page.getByText('Vercel READY')).toBeVisible()
})

test('organizer previews linked moves on mobile before any write', async ({ page }) => {
  await mockBackend(page)
  await signIn(page)
  await page.setViewportSize({ width: 375, height: 700 })
  const content: Record<string, string> = {
    readme: '[guide](guide.md)',
    guide: '![demo](demo.png)',
    demo: 'asset',
  }
  const tree = Object.entries(content).map(([sha, value], i) => ({
    sha,
    size: value.length,
    type: 'blob',
    mode: '100644',
    path: ['README.md', 'guide.md', 'demo.png'][i],
  }))
  const writes: string[] = []
  await page.route('https://api.github.com/repos/**/git/**', (route) => {
    const url = route.request().url()
    if (route.request().method() !== 'GET') writes.push(url)
    if (url.includes('/blobs/')) return route.fulfill({ body: content[url.split('/').pop()!] })
    return route.fulfill({
      json: url.includes('/ref/')
        ? { object: { sha: 'rev' } }
        : url.includes('/commits/')
          ? { tree: { sha: 'tree' } }
          : { tree, truncated: false },
    })
  })
  await page.goto('/')
  await page
    .getByRole('button', { name: /gittidy/i })
    .first()
    .click()
  await page.getByText(/Documentation & cleanup/).click()
  await page.getByText('Directory & asset organizer').click()
  await page.getByText('Scan files & assets').click()
  await page.getByLabel(/guide.md →/).check()
  await page.getByLabel(/demo.png →/).check()
  await page.getByText('Preview 2 moves').click()
  await expect(page.getByText('3 files · 2 Markdown link edits')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThan(3)
  await page.getByText('Review organizer PR').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  expect(writes).toEqual([])
})
