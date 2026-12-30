# GitTidy health and creative tools

## Start here

1. Use Node 24, run `npm ci`, and follow the GitHub OAuth setup in the README. Start with `npm run dev:full` to include the server functions. A frontend-only Vite preview cannot sign you in or call the AI providers.
2. On **Repos**, open **Scan, import & print**. Filter to a few projects and choose **Scan files**. This reads each README, file tree and tag list. A scan uses roughly three GitHub requests per repository. Open **Health matrix** to sort the additional columns. On phones, scroll inside the table or use **Details** in compact view.
3. For the previous dashboard, extract its ZIP and choose the **data.json** file in the import control. GitTidy matches owner and repo name against accessible repositories. Historical health values stay in memory through navigation until cleared or reloaded. It never executes the HTML. Clear the snapshot for live scans. Vercel state, domain information and npm findings are historical. A homepage or vercel.json alone does not establish deployment.
4. **Print summary** prepares recommendations. **Print with README** includes current text. Each repo starts on a separate page in one print job. Use the same buttons inside a single row for one repo per PDF. Check filters before including private repositories.
5. In **Review**, expand **Documentation & cleanup**. Edit missing document templates and replace placeholders. GPL v3 is optional and has distribution obligations. Review the generated move script on a clean branch before running it locally. It only moves selected root documentation into docs/. Check relative links afterward. It never deletes files.
6. On sparse projects, review the optional sample of up to four documentation or config files and two conventional source entry points. The sample is bounded and masks some sensitive lines. Inspect it yourself before opting in. Ordinary AI drafts already send the README, project metadata and notes. A filename scan cannot establish runtime behavior.
7. In **Promote**, edit a style, upload an image or enter a custom illustration brief. Compare against the exact destination paths on the default branch. Save or queue uploads and AI artwork before leaving. Animated stories export as browser SVG. The repository and social image exports are static PNGs. Upload the GitHub social card and Vercel avatar manually in their settings. Reference the favicon in your site's HTML or framework metadata.
8. **Apply** combines selected documents, generated README, settings and queued images. **Download TidyPack** includes before and after files where available and a change summary. Requeue after edits. New docs and artwork use a pull request. Approved metadata changes take effect immediately on confirmation, independently of merging. Save work before switching repositories.

## Directory and asset organizer

Open **Review → Documentation & cleanup → Directory & asset organizer** and choose **Scan files & assets**. GitTidy reads the current default branch and groups identical image, font, audio and video files by Git blob ID. Nothing is automatically removed. The first release suggests eligible guides and demo images at the repository root. It leaves platform icons and source directories in place.

Select moves and preview the Markdown link edits by line. This reads up to 100 regular Markdown and selected asset files at the same revision, with limits of 5 MB each and 16 MB total. Check HTML, code and external references manually. Files with complex paths, incomplete scans and LFS pointers can prevent a preview.

Save the before/after ZIP with its inverse move manifest and restoration instructions. The optional Markdown-only move script skips link edits. The organizer opens a separate pull request after confirmation and rejects a changed base. Merge or discard other drafts first and rescan after merging to avoid conflicting edits.

## Scores and data

GitTidy presentation awards up to 35 for README length, 20 each for description and homepage and 25 for topics. Live health gives 25 each for test files, CI configuration, no detected tracked environment file, and no recognized generated or stray files. Completeness combines half the presentation score with ten each for logo, favicon, changelog, license and contribution guide. Overall averages live health and completeness. These are heuristics. Unknown or incomplete trees cannot establish a missing file or earn a full health score. Imported scores use the source dashboard's rubric.

Browser storage holds scan filenames, counts and dates per login and repository. A changed GitHub update date invalidates a scan. Large scans may retain only the word count. Clear site data on a shared computer. GitTidy's existing OAuth flow also stores a GitHub token in local storage. Sign out after use. For a multi-user hosted service, migrate to server-managed HttpOnly sessions and scoped GitHub App access before broad rollout.

Optional cross-device presentation scores use Neon Postgres. Run [scores.sql](scores.sql) once in a dedicated database, grant the runtime role SELECT, INSERT and UPDATE only on this table, and set DATABASE_URL on the server. In Aa settings, enable sync and rescan. Refresh on the other device after enabling sync. Only account ID, repo ID, update date and word count are stored. Disabling sync stops new transfers. Delete saved rows in the database to erase prior history. Full file checks require a local rescan.

## Provider configuration

Use Vercel server environment variables or an ignored local .env.local. Redeploy after changes. Never use a VITE_ prefix for secrets.

- For routine README work, start with a current Gemini Flash model with structured output. For complex code inference use a supported Pro model in GEMINI_MODEL or the personal override. Check the [model catalog](https://ai.google.dev/gemini-api/docs/models) for current IDs and quota before choosing. Compare both on three repos by counting incorrect setup commands and unsupported claims. Automatic mode can send content to a fallback provider. Choose a single provider to prevent that.
- For **Personal Gemini**, use a deployment you control. Find your numeric GitHub ID in the id field of https://api.github.com/users/YOUR_LOGIN. For ID 12345, configure GITTIDY_GEMINI_12345 and optionally GITTIDY_MODEL_12345. The API resolves identity from GitHub. No browser key form or shared-provider fallback is used for that profile. For large teams use a managed secret vault with authorization instead of individual environment variables.
- For art, configure GITTIDY_ART_KEY with an OpenAI project key and GITTIDY_ART_USERS with comma-separated authorized GitHub logins. The default is gpt-image-1-mini. Override GITTIDY_ART_MODEL for a compatible image model. One paid illustration is reused across the set. Set provider spend controls and server-side rate limits before expanding access. The built-in limiter is per server instance. The six local styles require no AI key.

Do not expose a paid shared text provider to arbitrary GitHub accounts. Restrict deployment access or use personal profiles only. No database, provider subscription or paid deployment is required for local artwork and template generation.
