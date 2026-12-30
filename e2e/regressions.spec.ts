import { expect, test, type Page, type Route } from '@playwright/test'
import { mockBackend, signIn } from './fixtures'

/** Each test here reproduces a bug that shipped. */

test.beforeEach(async ({ page }) => {
  await mockBackend(page)
  await signIn(page)
})

async function openRepo(page: Page, name: string) {
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click()
}

async function generate(page: Page) {
  await page.getByRole('button', { name: 'Generate README' }).click()
  await expect(page.getByRole('button', { name: /choose changes/i })).toBeVisible()
}

test('a draft for one repo never lands on another', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let settled = false
  await page.route('**/api/generate', async (route: Route) => {
    await held
    // The app cancels this request, so fulfilling it may be refused.
    await route
      .fulfill({
        json: {
          previews: [
            { repoName: 'gittidy', readmeMd: '# Wrong repo', description: 'Wrong repo', topics: ['wrong'], deploySuggestion: '' },
          ],
        },
      })
      .catch(() => undefined)
    settled = true
  })

  await page.goto('/')
  await openRepo(page, 'gittidy')
  await page.getByRole('button', { name: 'Generate README' }).click()
  await page.getByRole('button', { name: /^\d?\s*repos$/i }).click()
  await openRepo(page, 'private-thing')
  await expect(page.getByRole('button', { name: 'Generate README' })).toBeEnabled()

  release()
  await expect.poll(() => settled).toBe(true)
  await page.waitForTimeout(300)

  await expect(page.getByRole('button', { name: 'Generate README' })).toBeVisible()
  await expect(page.getByText('Wrong repo')).toHaveCount(0)
})

test('retrying after a half-failed write does not write the README twice', async ({ page }) => {
  let readmeWrites = 0
  let patches = 0
  await page.route('https://api.github.com/repos/**', async (route) => {
    const request = route.request()
    if (request.method() === 'PUT' && request.url().includes('/contents/')) {
      readmeWrites += 1
      return route.fulfill({ json: { content: { path: 'README.md', sha: 'new-sha' } } })
    }
    if (request.method() === 'PATCH') {
      patches += 1
      return route.fulfill({ status: patches === 1 ? 500 : 200, json: {} })
    }
    return route.fallback()
  })

  await page.goto('/')
  await openRepo(page, 'gittidy')
  await generate(page)
  await page.getByRole('button', { name: /choose changes/i }).click()
  await page.getByRole('radio', { name: /straight to the default branch/i }).check()
  await page.getByRole('button', { name: /review & apply/i }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /^apply/i }).click()
  await expect(page.getByText(/README was written, but the rest failed/i)).toBeVisible()

  await dialog.getByRole('button', { name: /^apply/i }).click()
  await expect(dialog).toBeHidden()
  expect(readmeWrites).toBe(1)
  expect(patches).toBe(2)
})

test('retrying after a half-failed pull request write does not open a second pull request', async ({ page }) => {
  let pulls = 0
  let patches = 0
  await page.route('https://api.github.com/repos/**', async (route) => {
    const request = route.request()
    if (request.method() === 'POST' && request.url().endsWith('/pulls')) {
      pulls += 1
      return route.fulfill({ json: { html_url: 'https://github.com/octocat/gittidy/pull/9', number: 9 } })
    }
    if (request.method() === 'PATCH') {
      patches += 1
      return route.fulfill({ status: patches === 1 ? 500 : 200, json: {} })
    }
    return route.fallback()
  })

  await page.goto('/')
  await openRepo(page, 'gittidy')
  await generate(page)
  await page.getByRole('button', { name: /choose changes/i }).click()
  await page.getByRole('button', { name: /review & apply/i }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/nothing reaches the default branch until you merge it/i)).toBeVisible()
  await dialog.getByRole('button', { name: /^apply/i }).click()
  await expect(page.getByText(/pull request is open .*pull\/9.*, but the rest failed/i)).toBeVisible()

  await dialog.getByRole('button', { name: /^apply/i }).click()
  await expect(dialog).toBeHidden()
  expect(pulls).toBe(1)
  expect(patches).toBe(2)
})

test('suggesting metadata keeps the README draft ticked', async ({ page }) => {
  await page.goto('/')
  await openRepo(page, 'gittidy')
  await generate(page)
  await page.getByRole('button', { name: /suggest description/i }).click()
  await expect(page.getByText('Description and topics drafted.')).toBeVisible()
  await page.getByRole('button', { name: /choose changes/i }).click()

  await expect(page.getByRole('checkbox', { name: /README\.md/ })).toBeChecked()
})

test('an expired session returns to the sign-in screen', async ({ page }) => {
  await page.route('https://api.github.com/user**', (route) =>
    route.fulfill({ status: 401, json: {} }),
  )
  await page.goto('/')

  await expect(page.getByRole('button', { name: /sign in with github/i })).toBeVisible()
  await expect(page.getByText(/GitHub rejected the session/i)).toBeVisible()
})

test('generating early waits for the code digest when there is no README', async ({ page }) => {
  await page.route('**/git/trees/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800))
    await route.fulfill({ json: { tree: [{ type: 'blob', path: 'package.json' }] } })
  })
  await page.route('**/contents/package.json**', (route) =>
    route.fulfill({ body: '{"name":"digest-marker"}' }),
  )

  await page.goto('/')
  await openRepo(page, 'bare-project')
  const sent = page.waitForRequest('**/api/generate')
  await page.getByRole('button', { name: 'Generate README' }).click()

  expect((await sent).postData()).toContain('digest-marker')
})

async function serveReadme(page: Page, content: string) {
  await page.route('**/repos/octocat/gittidy/readme', (route) =>
    route.fulfill({
      json: {
        path: 'README.md',
        sha: 'abc123',
        content: Buffer.from(content, 'utf8').toString('base64'),
      },
    }),
  )
}

test('a long README reaches the AI with its ending intact', async ({ page }) => {
  await serveReadme(page, `# Long\n\n${'word '.repeat(4000)}\n\n## LAST SECTION`)
  await page.goto('/')
  await openRepo(page, 'gittidy')

  const sent = page.waitForRequest('**/api/generate')
  await page.getByRole('button', { name: 'Generate README' }).click()
  expect((await sent).postData()).toContain('LAST SECTION')
})

test('a README too long to send whole is refused, not cut', async ({ page }) => {
  await serveReadme(page, `# Huge\n\n${'word '.repeat(7000)}`)
  let requests = 0
  page.on('request', (request) => {
    if (request.url().includes('/api/generate')) requests += 1
  })
  await page.goto('/')
  await openRepo(page, 'gittidy')
  await page.getByRole('button', { name: 'Generate README' }).click()

  await expect(page.getByText(/too long to rewrite/i)).toBeVisible()
  expect(requests).toBe(0)
})

test('an image added on Promote rides in the same pull request and the TidyPack', async ({ page }) => {
  const blobs: string[] = []
  let treePaths: string[] = []
  await page.route('https://api.github.com/repos/**', async (route) => {
    const request = route.request()
    if (request.method() === 'POST' && request.url().endsWith('/git/blobs')) {
      blobs.push(String((request.postDataJSON() as { content: string }).content).slice(0, 12))
    }
    if (request.method() === 'POST' && request.url().endsWith('/git/trees')) {
      treePaths = (request.postDataJSON() as { tree: Array<{ path: string }> }).tree.map((entry) => entry.path)
    }
    return route.fallback()
  })

  await page.goto('/')
  await openRepo(page, 'gittidy')
  await generate(page)
  await page.getByRole('button', { name: /promote/i }).click()
  await page.getByRole('tab', { name: 'Images' }).click()
  await page.getByRole('button', { name: 'Add to pull request' }).first().click()
  await expect(page.getByRole('button', { name: 'Update in pull request' }).first()).toBeVisible()

  await page.getByRole('button', { name: /apply/i }).first().click()
  await expect(page.getByText('Adds docs/brand/logo.png, from the Promote step')).toBeVisible()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download TidyPack' }).click()
  expect((await download).suggestedFilename()).toBe('gittidy-TidyPack.zip')

  await page.getByRole('button', { name: /review & apply/i }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('docs/brand/logo.png → added, in a pull request')).toBeVisible()
  await dialog.getByRole('button', { name: /^apply/i }).click()
  await expect(dialog).toBeHidden()

  expect(treePaths.sort()).toEqual(['README.md', 'docs/brand/logo.png'])
  // A PNG's base64 always starts with iVBORw0KGgo.
  expect(blobs.some((blob) => blob.startsWith('iVBORw0KGgo'))).toBe(true)
})

test('the analysis lists what the repo holds and sends the owner answers with the next draft', async ({ page }) => {
  let extraNotes = ''
  await page.route('**/api/generate', async (route) => {
    extraNotes = (route.request().postDataJSON() as { context?: { extraNotes?: string } }).context?.extraNotes ?? ''
    return route.fallback()
  })

  await page.goto('/')
  await openRepo(page, 'gittidy')
  await page.getByRole('button', { name: /full analysis/i }).click()

  const dialog = page.getByRole('dialog', { name: /analysis: gittidy/i })
  await expect(dialog.getByText(/committed environment file: \.env/i)).toBeVisible()
  await expect(dialog.getByText('1 test file', { exact: true }).first()).toBeVisible()
  await dialog.getByLabel('What part are you proudest of?').fill('The one-pull-request writer')
  await dialog.getByRole('button', { name: 'Done' }).click()
  await expect(dialog).toBeHidden()

  await generate(page)
  expect(extraNotes).toContain('Owner, asked "What part are you proudest of?": The one-pull-request writer')
  expect(extraNotes).toContain('1 test files')
  // The drafts raise the score, shown as before → after in the health panel.
  await expect(page.getByText(/with the current drafts the score would be \d+ out of 100/i)).toBeAttached()

  // Answers survive a reload, on this device.
  await page.reload()
  await openRepo(page, 'gittidy')
  await page.getByRole('button', { name: /full analysis/i }).click()
  await expect(page.getByLabel('What part are you proudest of?')).toHaveValue('The one-pull-request writer')
})
