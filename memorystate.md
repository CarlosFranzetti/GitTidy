# GitTidy memory

The hand-over file: read this first in a new chat. Last rewritten **31 December
2026**. The full history it replaces is in
[`docs/history/2026-12-memorystate-before-cleanup.md`](docs/history/2026-12-memorystate-before-cleanup.md).

| File | What it holds |
| --- | --- |
| this file | What GitTidy does today, decisions, open questions, the next planned work |
| [`docs/VISION.md`](docs/VISION.md) | The owner's full wish list (not a commitment) |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | The agreed order of work |
| [`docs/HEALTH-STUDIO.md`](docs/HEALTH-STUDIO.md) | User guide for the current tools and server setup |
| [`CLAUDE.md`](CLAUDE.md) | Rules and architecture for coding agents |

## 1. What GitTidy is

A web app that signs in with GitHub, scores how well each repo presents itself,
drafts better READMEs, descriptions, topics and artwork with AI, and writes back
**only what the owner ticks**, normally as one pull request per repo.

- **Live:** <https://git-tidy.vercel.app> (Vercel project `git-tidy`, built from `main`).
- **Owner:** Los (Carlos Franzetti). Look: **A Midnight** (dark navy, violet,
  with teal, amber and rose for state). Logo: `docs/brand/gittidy-logo.png`.
- **Stack:** React 19, TypeScript, Tailwind v4, Vite, Vercel Functions on Node 24.

Hard rules (details in CLAUDE.md): confirmation before every GitHub write; never
send an unticked field; no `rehype-raw`; no new UI libraries; `api/` never
imports `src/` and uses `.js` import extensions.

## 2. What it does today

Read from the code on 31 December 2026 (main at `c7128bd`).

**Repos (home).** Filter tiles, search, a facet menu (public, private, archived,
unscanned, database, Vercel, npm findings, missing file), sortable and
resizable columns that can be shown or hidden, saved per phone or desktop.
**Health matrix** adds overall, health and completeness scores and 15 file
checks (README, logo, favicon, CLAUDE.md, AGENTS.md, PRD, spec, changelog,
memory, license, `.env.example`, `vercel.json`, contributing, CI, tags) plus
stack, database, deploy, npm and last push. Rows expand to a detail card.
**Scan, import & print:** scan files for the filtered repos, import an old
dashboard `data.json`, print a summary with or without READMEs.

**Review.** Tone (professional, minimal, technical, fun), 12 languages, notes;
generate a README, or description and topics only, or refine in plain English.
Full-screen editor. Health checklist with the score now → with drafts. **Full
analysis** of the file tree with owner questions whose answers go to the AI. An
opt-in redacted code sample when the README is nearly empty. **Documentation &
cleanup:** templates for missing docs (contributing, security, changelog, code
of conduct, support, PRD, TDD, memory, agent files, PR template, optional
GPL-3). **Directory & asset organizer:** duplicate media, proposed moves into
`docs/`, Markdown link repair, before/after ZIP, its own pull request.

**Apply.** Tick README, description, topics, homepage and queued files. One pull
request by default (forced when files are queued), or straight to the default
branch for a README alone. Repo settings apply directly at the same
confirmation. **Download TidyPack.**

**Promote.** Link previews; generated logo, favicon, Vercel avatar, social
preview, banner and Instagram story (animated SVG option) with per-repo style;
upload your own or a paid AI illustration; compare with the repo's current
file; save, zip all art, or add to the pull request; posting queue drafts for
LinkedIn, Bluesky, X and Reddit with subreddit suggestions.

**Settings ("Aa").** Themes Light, Dark, Auto, Paper, Forest; typeface; writing
model Auto, Gemini only, OpenRouter only or Personal Gemini; Neon score sync.

**Writes to GitHub:** `openTidyPullRequest` (Apply and organizer, each behind a
confirmation), `updateRepositoryReadme` (direct mode only),
`updateRepositoryMetadata` (ticked settings only). Nothing else writes.

**AI.** Text: Gemini first if `GEMINI_API_KEY`, then OpenRouter. "Personal
Gemini" means the server operator sets `GITTIDY_GEMINI_<githubId>`: there is
**no way yet for a user to paste their own key**. Art: `api/art.ts`, OpenAI
images, only for logins in `GITTIDY_ART_USERS`.

**Storage.** Browser only, except opt-in Neon score sync (`api/scores.ts`,
`DATABASE_URL`). Keys: `gittidy.github-token`, `.theme`, `.font`, `.language`,
`.provider`, `.answers.*`, `.brand.*`, `.scan.*`, `.sync.*`,
`.dashboard-columns.v1`.

**Server environment:** `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`,
`GITHUB_OAUTH_SCOPE`, `PUBLIC_APP_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL`,
`GEMINI_FALLBACK_MODELS`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`,
`OPENROUTER_FALLBACK_MODELS`, `DATABASE_URL`, `GITTIDY_ART_KEY`,
`GITTIDY_ART_USERS`, `GITTIDY_ART_MODEL`, `GITTIDY_GEMINI_<id>`,
`GITTIDY_MODEL_<id>`.

**Tests:** 338 Vitest tests in 31 files; Playwright specs for flow, regressions,
responsive, health, dashboard columns and posting queue (Chromium projects run
in the cloud sandbox; Firefox and WebKit only in CI).

## 3. Known gaps and bugs

- **Printing is the browser printing detail cards**, not tables: no column
  choice, no summary or clean-up order. The owner's table spec is in VISION §5.
- No user-entered AI keys; the Personal profile only works for whoever runs the deployment.
- No flow yet to identify a repo with no README from its code, beyond the opt-in sample.
- `api/scores.ts` has no rate limit and returns bare 503s.
- `docs.tsx` downloads revoke the object URL after 1 s, which can cancel downloads in Safari.
- Tag lookups on the dashboard swallow errors, so a rate limit shows "Tags unknown".
- `App.tsx` `queueForSelection` reads `activeId` before its declaration: works, but fragile.
- README SHA can go stale (409 is reported, not retried); READMEs over 30,000 characters are refused for a full rewrite.
- CI ("verify") was reported failing on main on 12 December; not rechecked since, cause unknown.

## 4. Decisions taken by the owner

Newest first. Earlier history: [`docs/history/`](docs/history/).

| Date | Decision |
| --- | --- |
| 2026-12-31 | Next build slice: **README options**. Before more building, plan further and run the **agent blind test** (§6). The full wish list is now [`docs/VISION.md`](docs/VISION.md). |
| 2026-12-27 | The rebuild happens **inside GitTidy**, in the **A Midnight** look. No new repo, no rename. |
| 2026-12-27 | Slice order chosen: per-repo analysis, then README options. |
| 2026-12-13 | Sign-in is **GitHub only**. Dashboard is home; the old flow stays as quick tidy. Writes are **one pull request per repo**. AI images ship in the same queue. TidyPack zip named `REPOname-TidyPack.zip`. Public users; users may bring their own AI keys, kept in their browser ("bingo"), free OpenRouter otherwise. Hosting on the existing Vercel project `git-tidy`. |
| 2026-12-13 | The owner's logo (navy background) everywhere; the G mark alone at favicon size. |

## 5. Open questions for the owner

1. **Own AI keys** (roadmap item 3): confirm the design. Each user pastes a key in Settings; it stays in their browser and travels only with their own requests; the server uses it instead of the shared key and never stores it. Which providers first: OpenAI, Anthropic, Gemini? A separate image key: OpenAI only, or others too?
2. How the existing **Personal Gemini** profile (server environment variables per GitHub ID) should relate to user keys: keep both, or replace it.
3. **Similar-project research** needs web search. Ask users for a search API key when their AI cannot search, or grey the feature out?
4. The **archive-v1** tag at commit 126c37c: create it or not. (The source of the pre-rebuild app is also kept under `archive/`.)
5. Sign-in on the live site needs `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in Vercel. Done yet?
6. The blind test (§6): approve its scope and cost, and whether real AI output is wanted (needs a provider key in the test environment).

## 6. Planned: agent blind test on the owner's real repos

Asked for on 31 December 2026. **Not started; scope to be confirmed.**

- **Nothing is written to the owner's repos.** The app runs locally against
  read-only copies of his 45 repos (cloned for analysis in December), served
  through a mock GitHub that records attempted writes instead of sending them.
- **3 to 4 agents on a cheaper model**, each a different user: e.g. pro and
  technical, fun with emojis, minimal, and a first-timer. Each tidies a few
  repos in its own style without seeing the others' work.
- **Evidence per agent:** screenshots, the printed report as PDF, and a
  screen recording with burned-in subtitles saying what it did and why
  (Playwright video plus ffmpeg).
- **Round table:** the agents discuss what they did, what they suggest and the
  bugs they found. Delivered as a readable human-style conversation, with
  Claude chairing.
- **Sign-off:** a Fable agent reviews everything and grills the owner before
  any change is made.
- **Limits to state up front:** real AI drafts need a provider key in the test
  environment; without one the agents test the flow, not the writing quality.
  Video and multi-agent runs use many tokens.

## 7. Working agreements

- Grill the owner before any big change; never act on a short "yes" that does
  not say what it approves.
- Claude cannot open pull requests on this repo from the cloud session (GitHub
  refuses with 403); push a branch and the owner opens it.
- The owner prefers new chats once a step is done, to save tokens: this file is
  the hand-over.
