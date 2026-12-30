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
  await page
    .locator('input[type=file]')
    .setInputFiles({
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
