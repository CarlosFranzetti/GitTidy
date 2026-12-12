import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PromoteStep } from './promote-step'
import { defaultBrandStyle } from '../features/promo/brand'

const REPO = {
  name: 'gittidy',
  fullName: 'octocat/gittidy',
  description: 'Polish your GitHub repos before anyone clicks them.',
  language: 'TypeScript',
  topics: ['react', 'github'],
  homepage: 'https://git-tidy.example',
  private: false,
}

function mockPreview(body: object, status = 200) {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  )
}

function setup(overrides: Partial<typeof REPO> = {}) {
  const repo = { ...REPO, ...overrides }
  const onStyleChange = vi.fn()
  const notify = vi.fn()

  render(
    <PromoteStep
      repo={repo}
      token="gho_test"
      style={defaultBrandStyle(repo)}
      onStyleChange={onStyleChange}
      onBack={vi.fn()}
      notify={notify}
    />,
  )

  return { onStyleChange, notify }
}

describe('PromoteStep', () => {
  beforeEach(() => {
    mockPreview({ url: 'https://git-tidy.example/', title: 'GitTidy', description: '', image: '', icon: '' })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows what GitHub sends for the repo link and the generated replacement', async () => {
    setup()

    const images = screen.getAllByRole('presentation', { hidden: true })
    expect(images[0]).toHaveAttribute('src', 'https://opengraph.githubassets.com/1/octocat/gittidy')
    expect(images[1].getAttribute('src')).toMatch(/^data:image\/svg\+xml/)
    await screen.findByText(/sets no preview image/i)
  })

  it('offers the meta tags when the live site has no preview image', async () => {
    setup()

    expect(await screen.findByText(/sets no preview image/i)).toBeInTheDocument()
    expect(screen.getByText(/og:image" content="https:\/\/git-tidy\.example\/og-image\.png"/)).toBeInTheDocument()
  })

  it('shows the site image when the page sets one', async () => {
    mockPreview({
      url: 'https://git-tidy.example/',
      title: 'GitTidy',
      description: '',
      image: 'https://git-tidy.example/og.png',
      icon: '',
    })
    setup()

    await waitFor(() =>
      expect(
        screen
          .getAllByRole('presentation', { hidden: true })
          .some((image) => image.getAttribute('src') === 'https://git-tidy.example/og.png'),
      ).toBe(true),
    )
  })

  it('reports a dead live link instead of pretending there is a preview', async () => {
    mockPreview({ error: 'That link answered with an error (404).' }, 502)
    setup()

    expect(await screen.findByText(/answered with an error \(404\)/)).toBeInTheDocument()
  })

  it('does not call the preview service when there is no homepage', () => {
    setup({ homepage: '' })

    expect(fetch).not.toHaveBeenCalled()
    expect(screen.getByText(/no homepage link/i)).toBeInTheDocument()
  })

  it('says a private repo has no public preview', async () => {
    setup({ private: true })

    expect(screen.getByText(/private repos show no preview/i)).toBeInTheDocument()
    await screen.findByText(/sets no preview image/i)
  })

  it('reports style edits upward', async () => {
    const user = userEvent.setup()
    const { onStyleChange } = setup()

    await user.click(screen.getByText('Style for this repo'))
    await user.click(screen.getByRole('button', { name: 'Pixel' }))

    expect(onStyleChange).toHaveBeenCalledWith(expect.objectContaining({ template: 'pixel' }))
  })

  it('drafts a Reddit post for the chosen subreddit', async () => {
    const user = userEvent.setup()
    setup()

    await user.click(screen.getByRole('tab', { name: 'Reddit' }))
    expect(screen.getByLabelText('Post title')).toHaveValue(
      'I built gittidy: Polish your GitHub repos before anyone clicks them',
    )

    await user.click(screen.getByRole('button', { name: /r\/webdev/ }))
    expect((screen.getByLabelText('Post title') as HTMLInputElement).value).toMatch(
      /^\[Showoff Saturday\] /,
    )
    expect(screen.getByRole('link', { name: 'Open r/webdev' })).toHaveAttribute(
      'href',
      'https://www.reddit.com/r/webdev/submit',
    )
  })

  it('warns that subreddit suggestions are not a live check', async () => {
    const user = userEvent.setup()
    setup()

    await user.click(screen.getByRole('tab', { name: 'Reddit' }))
    expect(screen.getByText(/not a live check/i)).toBeInTheDocument()
  })
})
