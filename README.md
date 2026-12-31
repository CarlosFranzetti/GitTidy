<p align="center">
  <img src="docs/brand/gittidy-logo.png" alt="GitTidy" width="200">
</p>

# GitTidy 🚀✨

Polish the repo before anyone clicks it.

GitTidy scores how well your GitHub repositories present themselves, drafts a better README, description, and topics with AI, and writes back **only** the parts you tick.

**Live Demo:** [git-tidy.vercel.app](https://git-tidy.vercel.app)

---

## ✨ Features

See [the health dashboard, creative tools and optional server setup](docs/HEALTH-STUDIO.md) for scanning, local import, printing, artwork and personal model settings.

- 📊 **Repo Health Score:** Live checklist showing your score before and after your drafts.
- 🤖 **AI-Powered Drafts:** Generates READMEs, descriptions, topics, and homepages using Gemini with an OpenRouter fallback.
- 📝 **Full-Screen README Editor:** Markdown preview with plain English refinement and support for 12 languages and 4 tones.
- 🛡️ **Safe & Transparent:** Nothing reaches GitHub without an explicit confirmation. File changes go into a single pull request!
- 🎨 **Promote Mode:** Generate logos, social previews, banners, and Reddit post drafts once your repo is tidy.
- 🗂️ **Dashboard & Health Matrix:** Every repo, public and private, with filters, file checks, scans and printable summaries.
- 🧭 **Full Analysis:** What each repo is made of, what holds it back, and questions whose answers guide the AI.
- 🧹 **Docs & Organizer:** Templates for missing docs, and safe moves of guides and images with link repair.
- 📦 **TidyPack:** A zip of the old and new versions of everything you change.

---

## 🛠️ Tech Stack

- React 19
- TypeScript
- Tailwind v4
- Vite
- Vercel Functions

---

## 🚀 Quick Start Setup

Needs Node 24, the version Vercel builds and runs it on.

```bash
npm install
npm run dev        # UI only, port 5173
npm run dev:full   # full stack, port 3000
```

Create a `.env.local` file:

```env
GEMINI_API_KEY=          # optional but recommended
OPENROUTER_API_KEY=      # fallback provider
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
```

OAuth callback URL: `http://localhost:3000/api/github/oauth/callback`

### Useful Commands

- `npm run build` - Type-check and build
- `npm run lint` - ESLint
- `npm run typecheck` - App, API and tests
- `npm test` - Run 338 unit and component tests
- `npm run test:e2e` - Playwright browser matrix

---

## 🔗 Links

- **Live App:** [https://git-tidy.vercel.app](https://git-tidy.vercel.app)
- **Docs:** Check out the [`docs/`](./docs/) folder for API setups, security reviews, and testing strategies.

---

## Roadmap

[The roadmap](docs/ROADMAP.md) gives the order of work; [the vision](docs/VISION.md) is the full wish list.
