import type { BrandRepo } from './brand'

export type SubredditSuggestion = {
  name: string
  why: string
  /** A rule worth checking before posting. Not verified live — see below. */
  caution?: string
}

type Rule = { match: RegExp; subs: SubredditSuggestion[] }

/**
 * A hand-written map, not a live lookup. Subreddits rename, go private and
 * change their self-promotion rules, so the UI tells the user to read each
 * sidebar before posting rather than presenting these as verified.
 */
const RULES: Rule[] = [
  {
    match: /\b(rekordbox|cdj|dj|beatmatch|serato|traktor)\b/i,
    subs: [
      { name: 'Beatmatch', why: 'DJs who trade tools and tips' },
      { name: 'DJs', why: 'Largest DJ community', caution: 'Strict on self-promotion; ask the mods first' },
    ],
  },
  {
    match: /\b(vinyl|discogs|record collection|crates?)\b/i,
    subs: [
      { name: 'vinyl', why: 'Record collectors', caution: 'Check the self-promotion rule' },
      { name: 'discogs', why: 'People who already catalogue their records' },
    ],
  },
  {
    match: /\b(juce|vst|au plugin|audio[- ]plugin|dsp|synth|drum machine|saturation|transient)\b/i,
    subs: [
      { name: 'JUCE', why: 'Other plugin developers' },
      { name: 'synthesizers', why: 'Synth and sound design people', caution: 'Check the self-promotion rule' },
      { name: 'WeAreTheMusicMakers', why: 'Music producers', caution: 'Promotion is usually limited to a weekly thread' },
    ],
  },
  {
    match: /\b(techno|house music|dub|rave|nightlife|club)\b/i,
    subs: [
      { name: 'TechnoProduction', why: 'Techno producers' },
      { name: 'Techno', why: 'Techno fans', caution: 'Check the self-promotion rule' },
    ],
  },
  {
    match: /\b(game|arcade|pixel[- ]art|8-?bit|retro|shooter|roguelike)\b/i,
    subs: [
      { name: 'WebGames', why: 'Games playable in a browser tab', caution: 'Link straight to the playable game' },
      { name: 'playmygame', why: 'Players who want to try new games' },
      { name: 'IndieGaming', why: 'Indie game players', caution: 'Self-promotion limits likely apply' },
      { name: 'IndieDev', why: 'Indie developers sharing progress' },
    ],
  },
  {
    match: /\b(cli|terminal|shell|bash|command[- ]line)\b/i,
    subs: [
      { name: 'commandline', why: 'People who live in the terminal' },
      { name: 'linux4noobs', why: 'Learners getting used to a shell' },
    ],
  },
  {
    match: /\b(github|readme|repo(sitory)?|git)\b/i,
    subs: [
      { name: 'github', why: 'GitHub users' },
      { name: 'coolgithubprojects', why: 'Made for linking GitHub repos' },
    ],
  },
  {
    match: /\b(react[- ]native|expo)\b/i,
    subs: [
      { name: 'reactnative', why: 'React Native developers' },
      { name: 'expo', why: 'Expo developers' },
    ],
  },
  {
    match: /\b(react|vite|next\.?js|tailwind|typescript|javascript|web[- ]app|pwa)\b/i,
    subs: [
      { name: 'webdev', why: 'Large web developer audience', caution: 'Project posts are usually limited to Showoff Saturday' },
      { name: 'reactjs', why: 'React developers', caution: 'Check the self-promotion rule' },
    ],
  },
  {
    match: /\b(python|django|flask|fastapi)\b/i,
    subs: [{ name: 'Python', why: 'Python developers', caution: 'Check the showcase rule' }],
  },
  {
    match: /\b(rust|cargo)\b/i,
    subs: [{ name: 'rust', why: 'Rust developers' }],
  },
  {
    match: /\b(swift|ios|macos|apple silicon)\b/i,
    subs: [
      { name: 'swift', why: 'Swift developers' },
      { name: 'macapps', why: 'People looking for Mac software', caution: 'Check the self-promotion rule' },
    ],
  },
  {
    match: /\b(ai|llm|gpt|gemini|openrouter|claude)\b/i,
    subs: [{ name: 'SideProject', why: 'Built for sharing side projects' }],
  },
]

const ALWAYS: SubredditSuggestion[] = [
  { name: 'SideProject', why: 'Built for sharing side projects' },
  { name: 'opensource', why: 'Open source audience', caution: 'Needs an open source license on the repo' },
]

export function suggestSubreddits(repo: BrandRepo, limit = 8): SubredditSuggestion[] {
  const haystack = [repo.name, repo.description, repo.language, ...repo.topics]
    .join(' ')
    .replace(/[-_]/g, ' ')
  const withHyphens = [repo.name, repo.description, repo.language, ...repo.topics].join(' ')
  const seen = new Set<string>()
  const result: SubredditSuggestion[] = []

  const add = (subs: SubredditSuggestion[]) => {
    for (const sub of subs) {
      const key = sub.name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      result.push(sub)
    }
  }

  for (const rule of RULES) {
    if (rule.match.test(haystack) || rule.match.test(withHyphens)) add(rule.subs)
  }
  add(ALWAYS)

  return result.slice(0, limit)
}

export function draftRedditPost(
  repo: BrandRepo,
  subreddit: string,
  tagline: string,
): { title: string; body: string } {
  const what = (tagline || repo.description).replace(/[.!…]+$/, '')
  const prefix = subreddit.toLowerCase() === 'webdev' ? '[Showoff Saturday] ' : ''
  const headline = what ? `I built ${repo.name}: ${what}` : `I built ${repo.name}`
  const title = `${prefix}${headline}`.slice(0, 300)

  const body = [
    `Hi r/${subreddit},`,
    '',
    `I built ${repo.name}. ${repo.description || '[One sentence on what it does.]'}`,
    '',
    '**Why I made it:** [The problem you kept hitting. Two sentences, in your own words.]',
    '',
    '**What it does:**',
    '- [The feature people care about most]',
    '- [A second feature]',
    '- [What makes it different from the usual option]',
    '',
    repo.homepage ? `**Try it:** ${repo.homepage}` : '**Demo:** [add a link or a short video]',
    `**Code:** https://github.com/${repo.fullName}`,
    '',
    'I would like feedback on [one specific thing]. What would make this useful for you?',
  ].join('\n')

  return { title, body }
}
