import { describe, expect, it } from 'vitest'
import type { BrandRepo } from './brand'
import { draftRedditPost, suggestSubreddits } from './subreddits'

const BASE: BrandRepo = {
  name: 'thing',
  fullName: 'octocat/thing',
  description: '',
  language: '',
  topics: [],
  homepage: '',
}

const names = (repo: Partial<BrandRepo>) =>
  suggestSubreddits({ ...BASE, ...repo }).map((sub) => sub.name)

describe('suggestSubreddits', () => {
  it('always offers a general fallback', () => {
    expect(names({})).toEqual(['SideProject', 'opensource'])
  })

  it('matches on topics, including hyphenated ones', () => {
    expect(names({ topics: ['dj-tools'] })).toContain('Beatmatch')
    expect(names({ topics: ['pixel-art', 'game'] })).toContain('WebGames')
  })

  it('matches on description and language', () => {
    expect(names({ description: 'A CLI trainer for the terminal' })).toContain('commandline')
    expect(names({ language: 'TypeScript' })).toContain('webdev')
  })

  it('never repeats a subreddit and respects the limit', () => {
    const result = names({
      description: 'A React game about a DJ with vinyl, built with JUCE and an AI CLI for GitHub',
      language: 'TypeScript',
    })
    expect(new Set(result).size).toBe(result.length)
    expect(result.length).toBeLessThanOrEqual(8)
  })
})

describe('draftRedditPost', () => {
  const repo: BrandRepo = {
    ...BASE,
    name: 'GitTidy',
    fullName: 'octocat/GitTidy',
    description: 'Polish your repos.',
    homepage: 'https://git-tidy.example',
  }

  it('builds a title and links to the site and the code', () => {
    const post = draftRedditPost(repo, 'SideProject', 'Polish your repos.')
    expect(post.title).toBe('I built GitTidy: Polish your repos')
    expect(post.body).toContain('**Try it:** https://git-tidy.example')
    expect(post.body).toContain('**Code:** https://github.com/octocat/GitTidy')
  })

  it('uses the Showoff Saturday prefix for r/webdev', () => {
    expect(draftRedditPost(repo, 'webdev', 'x').title.startsWith('[Showoff Saturday] ')).toBe(true)
  })

  it('asks for a demo when there is no live link, rather than inventing one', () => {
    const post = draftRedditPost({ ...repo, homepage: '' }, 'SideProject', '')
    expect(post.body).toContain('**Demo:** [add a link or a short video]')
    expect(post.body).not.toContain('Try it')
  })

  it('caps the title at Reddit’s 300 characters', () => {
    expect(draftRedditPost(repo, 'SideProject', 'x'.repeat(500)).title.length).toBeLessThanOrEqual(300)
  })
})
