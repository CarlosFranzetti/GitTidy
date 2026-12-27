# GitTidy rebuild: dashboard, AI rewrite, one pull request per repo

Status: **in progress**. Look chosen 27 December: **A Midnight**, built inside GitTidy itself (no new repo, no rename). Collected from the owner's answers of 11 to 13 December 2026.
Nothing here is built yet except what "Done" says.

GitTidy moves from a one-repo step flow to a dashboard of every repo the user can
reach, with an analysis per repo, AI rewrites shown next to what is there now, and
a queue of approved changes that ships as one pull request per repo.

## Decided

| Topic | Decision |
| --- | --- |
| Sign-in | GitHub OAuth only (no Discogs). |
| Home screen | The dashboard. The old Pick → Review → Apply flow stays as **Quick tidy**. |
| Writing to repos | Approved changes queue up. One confirmation opens **one pull request per repo** with every file change in one commit and a written description. Description, topics and homepage are repo settings, not files: applied at the same confirmation and listed in the pull request. |
| AI images | In this release, collected in the same queue as everything else. |
| TidyPack | `REPOname-TidyPack.zip`: old files under `before/`, new under `after/`, `CHANGES.md`. |
| Archive export | A "save everything" zip of the current data and images, dated, with an `info.md` describing the archive. |
| Who it is for | Public users. |
| AI keys | Users may enter their own key (OpenAI, Anthropic, Google Gemini, others). Without one, GitTidy falls back to free OpenRouter models. Keys stay in the user's browser only and are sent only with their own requests. |
| Hosting | The existing Vercel project `git-tidy` at git-tidy.vercel.app. |
| Look | Three options mocked up for desktop and iPhone; owner to pick. |
| Logo | The owner's logo on its navy background (`docs/brand/gittidy-logo.png`) everywhere: README, sign-in screen, app icon, and the link preview card. Small sizes (favicon, app header) use the G mark alone, because the wordmark cannot be read at 16 to 36 px. |

## Feature list

### Dashboard
- Every repo, public and private, with plan, score, live-link status, link previews and "fix first".
- Filters: needs a fix, private, ready, by type. Sorting on every column.
- Rescan, and "save everything as zip" (the archive export above).

### Per-repo analysis
- What it is, what works, what holds it back, and questions for the owner, whose answers feed every AI call.
- Reads the repo itself: languages, tests, CI, license, committed `.env` files, template READMEs, build output committed by mistake, dead homepage links.
- Optional deep scan of the source code, not only text files.
- Flags dead links and unclear claims in the README, and replaces em and en dashes.

### README generator options
- Tone, pick one: serious, funny, cool, technical, stoned, psychosis.
- Emojis on or off.
- Images: on or off, a count, and one text field per image saying what it shows (main screen, logo, feature, screenshot…).
- Title style, any of: colorful, serious, emojis, tips.
- Topics suggestions.
- Badges (shields.io): license, stars, build, deploy.
- README themes, applied as a whole (clean product page, docs first, arcade…).
- AI-written diagrams (Mermaid, which GitHub renders) and short tutorials, for the README and for a `docs/` folder.

### Images
- Shown, compared old vs new, and replaceable: GitHub social preview, site link preview (og:image), icon, favicon, logo, banner, screenshots.
- Each one: keep, upload your own, deterministic generator, or AI-generated.
- The social preview still has no GitHub API: GitTidy prepares the image and links to the settings page.

### Share kits
- Separate exports for Reddit, Instagram, Facebook and a Vercel or project page, each with the right image sizes and copy.
- Subreddit suggestions, labelled as suggestions to check.

### Deploy help
- Guides for Vercel, Netlify, Cloudflare Pages and GitHub Pages when a repo has no working live link.

### Similar projects
- Web search for comparable projects, with links and images, what they do differently, how to stand out, and whether each is free, open source, subscription or paid.
- Needs a search source. Options: the user's AI provider's own web search, or a search API key. Unknown until built: which free models can search at all.

## Owner's wording read as

- "shims" as **shields.io badges**. "MetLife" as **Netlify**. Correct these if wrong.

## Suggested additions (not yet agreed)

1. Bulk mode: run the AI over every repo in the table, then review and approve in one pass.
2. Per-repo "health history", so a score change after a merged pull request is visible.
3. A repo-pair detector for near-duplicates (CRATES, Cratespace, DustBox), offering archive or merge.
4. A danger scan before anything is promoted: committed secrets, copyrighted binaries (for example ROM files), trademark names.
5. A public, shareable portfolio page built from the approved blurbs and images.
6. LinkedIn and resume lines generated from the same facts as the README.

## Done

On branch `claude/dashboard-midnight` (not merged):
- Per-repo analysis from the file tree (languages, tests, CI, license, committed `.env`, build output, large files, template README), shown by severity in "Full analysis", with questions for the owner whose answers feed every AI draft. Score shown now → with ticked drafts.
- One pull request per repo from the Apply step (default), with "Straight to the default branch" kept as an option. Images from Promote join the same pull request via "Add to pull request". "Download TidyPack" with `CHANGES.md` and a dated `info.md`.
- Dashboard home replacing the repo picker: score tiles that filter, search, sortable table (repo, score, fix first, stars, updated), private, archived and fork tags. "Fix first" never claims a README is missing before the repo is opened.

Earlier, merged in #22:

On branch `claude/tidy-pr-and-pack` (not merged):
- `openTidyPullRequest`: one commit, one branch, one pull request; refuses workflow files and `.git`.
- `buildTidyPack` and a dependency-free zip writer.
- Branding: favicon (.ico and 32 px), Apple touch icon, 192 and 512 px app icons, a 1200×630 link preview card (`public/og-image.png`), a 1280×640 GitHub social preview (`docs/brand/gittidy-social-preview.png`, upload by hand), and the logo in the README, app header and sign-in screen. The old Vite placeholder icons are gone.

## Open questions

- May the app's state be split out of `App.tsx` into a few modules? Invisible to users, needed for the dashboard's size.
- Similar-projects search: acceptable to ask users for a search API key when their AI provider cannot search?
- The archive tag `archive-v1` at commit 126c37c: create it?
