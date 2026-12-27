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
  await page.getByRole('button', { name: /pick/i }).click()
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
  await page.getByRole('button', { name: /review & apply/i }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /^apply/i }).click()
  await expect(page.getByText(/README was written, but the rest failed/i)).toBeVisible()

  await dialog.getByRole('button', { name: /^apply/i }).click()
  await expect(dialog).toBeHidden()
  expect(readmeWrites).toBe(1)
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
