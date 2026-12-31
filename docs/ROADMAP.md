# GitTidy roadmap

The agreed order of work. The owner's full wish list is in [VISION.md](VISION.md);
what is built today is in [memorystate.md](../memorystate.md). No dates are
promised. Each item is planned and the owner is asked before any big change.

[Setup and current tools](HEALTH-STUDIO.md) · [Security notes](SECURITY.md) · [Testing](TESTING.md)

## Now

| Order | Work | First useful result |
| --- | --- | --- |
| 0 | **Agent blind test on the owner's real repos**, read-only | Screenshots, PDFs and captioned videos of 3 to 4 agents using GitTidy in different styles, a discussion transcript, a bug list, and a Fable sign-off that grills the owner before changes. Plan in memorystate.md. |
| 1 | **README options** | Tone (serious, funny, cool, technical, stoned, psychosis), emojis, image count with a description per image, title style, badges, README themes |
| 2 | **Report-quality printing** | The archive and single-repo print as formatted tables (reversed header, 75% grey border, banded rows, centred numbers, switchable main columns, equal widths), then summary, recommendations and clean-up order |
| 3 | **Users' own AI keys** | A user pastes an OpenAI, Anthropic or Gemini key, kept in their browser and used only for their requests; free OpenRouter models otherwise; a separate image key |
| 4 | **Code-only repo understanding** | A repo with no README is described from its code; the AI asks the user when unsure, or 1 to 3 agents settle it in Automatic mode, and the reasoning is shown before commit |
| 5 | **A/B/C/D alternatives** | Up to three generated versions beside the original for any text or image |

## Next

- Three UI/UX options, themes, fonts, dark and light mode; drag-to-reorder, sortable, switchable and collapsible tables.
- Graphics engine on its own image API: favicon, logo, social art, Instagram and Reddit images, app screenshots, recorded tutorial videos, generated manuals.
- Full-colour and black-and-white PDFs with diagrams.
- Promotion: per-platform kits and quick posting (Instagram, TikTok, X, YouTube, Reddit, LinkedIn, email); similar-project research.

## Later

- Advice: periodic focus recommendations; groupings for grants, awards, competitions and jobs; merge or split suggestions.
- Plugins and schedules (organizer, security, code review, cloud preview, walkthroughs and manuals, language migration: detailed below).

## Done

- Dashboard home with filter tiles, search, responsive and customizable columns.
- Per-repo analysis with owner questions feeding the AI; score before and after drafts.
- One pull request per repo; images from Promote in the same pull request; TidyPack.
- Health matrix, scan history, print summary, creative studio, documentation packs.
- Directory and asset organizer, initial release (section 1).

## 1. Directory and asset organizer

**Initial release** · Scan Git blobs, group exact duplicate media, preview selected root guide and demo image moves, repair local Markdown links, and export a reversible ZIP or open a separate PR. See the [organizer guide](HEALTH-STUDIO.md#directory-and-asset-organizer). The checkboxes below cover the full planned scope.

- [ ] Inventory documents, source folders, screenshots, logos, icons, fonts, audio and video. Show thumbnails where safe, sizes, dimensions, location, license or attribution files and known references. Keep tracked originals.
- [ ] Find exact duplicates by content hash. Group visually similar images separately for human comparison. Label assets with no detected references as **usage unknown**. Dynamic imports, runtime URLs and platform asset catalogs can hide usage.
- [ ] Respect the existing framework layout. Protect build inputs, lockfiles, platform icon sets, symlinks, submodules, Git LFS pointers and generated or vendored directories. Flag ambiguous paths for review. Never flatten a source tree automatically.
- [ ] Preview each old and new path, affected links and the actual text diff. Start with Markdown links and images, then add parsers for HTML, CSS URLs, TypeScript imports and framework aliases. Block collisions including case-only conflicts on macOS. Keep an asset and its required references in one selectable group.
- [ ] Export a move manifest, inverse plan and before/after ZIP. Offer one reviewed branch and PR for selected groups. Recheck the base commit before writing. Keep deletion a separate, explicit action.

**First release test.** Move `guide.md` into `docs/` and `demo.png` into `docs/images/`. Rewrite the README link and the guide's embedded image. Check both rendered links, preserve image bytes and verify the inverse restores the original tree. A conflicting destination, symlink, truncated scan or changed base must leave GitHub untouched. The local script must preflight every selected path and refuse a dirty working tree before moving anything.

## 2. Security overview and replaceable providers

Start with read-only integrations. Let users select providers separately for security, code review, execution and migration. A repository can override account defaults. A disabled provider makes no requests.

| Plugin | Initial input | Returned result |
| --- | --- | --- |
| Security | Selected repo, revision and authorized alert feeds | Findings, affected locations, severity, source, timestamps and coverage |
| Code review | Base and head commits, approved diff and optional context | Line comments, suggested patches, confidence and test requests |
| Runner | Pinned archive, approved commands, fixture and resource limits | Exit status, checks, artifact references and cost |
| Migration | Selected module, source and target languages, tests | Compatibility plan, patch, verification results and rollback instructions |

- [ ] Define a versioned provider manifest with capabilities, supported languages, required scopes, external data destinations, retention, cost and cancellation behavior. Start with reviewed server adapters. Do not execute third-party plugin code inside the app server.
- [ ] Use short-lived, repository-scoped GitHub App access. Keep provider credentials in a server secret store and expose only connection names and status. Show the outgoing data before enabling an external provider. Revoke access on disconnect and never silently forward private code to another vendor.
- [ ] Add a collapsible security column with critical and high counts, last successful check, coverage and recommended next action. Keep presentation scores separate. Distinguish **zero findings**, **unsupported**, **permission denied**, **stale** and **failed**. Show a failed refresh alongside the last successful result.
- [ ] Start with GitHub [Dependabot alerts](https://docs.github.com/en/rest/dependabot/alerts) and [code scanning](https://docs.github.com/en/rest/code-scanning/code-scanning). Add a second provider through SARIF import. Evaluate Codex Security for patch risk and fix verification where an authorized integration exists. Track overlapping findings by rule, path and fingerprint while preserving each source. Add secret protection status, branch rules and dependency update coverage where permissions allow. Do not copy secret values into reports.

**Release test.** Switch between a GitHub adapter and a fixture provider without changing the dashboard. One shared alert keeps both sources. A denied or unavailable feed never appears green. Verify account separation, revocation and export redaction.

## 3. Code review plugin

- [ ] Compare a PR against its exact base commit. Start with [GitHub PR reviews](https://docs.github.com/en/rest/pulls/reviews). Evaluate CodeRabbit as another source where its reviews are visible and authorized. Distinguish importing an existing review from requesting a new paid run.
- [ ] Show findings by file, severity and provider. Include evidence, proposed edits and suggested regression tests. Mark a comment outdated after the head changes. Allow accept, dismiss with reason, or defer.
- [ ] Keep comments and suggested patches private drafts. Publishing a comment and creating a fix PR require separate confirmation. Never auto-approve or merge.

**Release test.** Review a sample PR with two providers, select one fix and check that the exported patch includes only that fix. A newer head must require a fresh comparison.

## 4. Cloud preview and screenshot capture

Begin with a user-approved preview URL and a scripted path through a web app. For repositories without a deployed preview, add a disposable runner such as [Vercel Sandbox](https://vercel.com/docs/sandbox) after isolation and spending limits are verified. Keep the runner replaceable.

- [ ] Show commit, build and start commands, package manager, network policy, time limit and estimated cost before execution. Require explicit approval for a run. Treat package installation and build scripts as untrusted code.
- [ ] Export only the pinned source into a fresh isolated environment. Keep GitHub tokens, provider secrets, production databases and host mounts outside it. Use synthetic data. Block private networks and metadata services, restrict outbound destinations, and cap CPU, memory, disk, duration and spend. Run the browser in isolation too. Cancel and destroy the environment on failure or timeout.
- [ ] Use [Playwright screenshots](https://playwright.dev/docs/screenshots) at desktop and phone widths. Wait for visible assertions, fonts and stable content. Include dark and light modes where supported. Mask sensitive regions before capture. Keep private artifacts access-controlled with short expiry.
- [ ] Compare two revisions using the same fixtures. Let the user crop, annotate, approve and send selected images to the organizer. A failed build should produce a redacted diagnostic report. Never substitute a fabricated screenshot.

**Release test.** Run a fixture at two widths, confirm the expected screen and verify teardown after success, cancellation and timeout. Reject prohibited network destinations and prove credentials are absent. Native macOS capture needs a separate macOS runner with Xcode.

## 5. Animated usage and manual writer

Use one recording for both deliverables. For example, record **choose a repo → expand its health report → export a ZIP** using a demo account.

- [ ] Start from explicit user steps or approved Playwright flows. Record the action, expected result, observed result and screenshot for every step. Stop at unexpected screens. Require a separate decision before actions that change data.
- [ ] Turn [browser video](https://playwright.dev/docs/videos) into a short MP4 or WebM with FFmpeg. Add captions, optional cursor highlights, zooms and pauses. Offer a small GIF, static poster, transcript and reduced-motion alternative. Mask private information during recording and review before publishing.
- [ ] Draft a quick start and full manual with prerequisites, numbered steps, annotated screenshots with alt text, expected results, troubleshooting and accessibility notes. Export editable Markdown, printable PDF and an asset ZIP. Link each section to its source commit, route and verification date. Mark unverified steps and let users edit them.
- [ ] On a later run, flag changed screens and regenerate only affected sections. Preserve manual edits with a three-way comparison.

**Release test.** A first-time user can follow the manual to produce the same ZIP. A failed step cannot be described as completed. Changing one screen flags only dependent steps and leaves approved prose intact.

## 6. Language migration plugin

Offer a feasibility report first. Select a module, map its public API, dependencies and platform constraints, then build a reference test suite before generating a patch. Keep the original implementation callable until the replacement passes. Treat each direction as a separately tested adapter.

| Direction | Pilot and bridge | Evidence required |
| --- | --- | --- |
| Python → C++ | Port a pure numerical function, retaining its Python API through [pybind11](https://github.com/pybind/pybind11) | Compare outputs, precision, exceptions, memory ownership and wheel builds on supported systems |
| TypeScript → Rust | Port a parser behind its existing TypeScript interface. Use [napi-rs](https://github.com/napi-rs/napi-rs) for Node or WebAssembly for browsers | Compare Unicode, invalid input, async errors, package size and timings including boundary overhead |
| macOS Swift → Objective-C | Start with a Foundation utility. Expose a compatible [Swift interface to Objective-C](https://developer.apple.com/documentation/swift/importing-swift-into-objective-c) while moving callers | Build both targets in Xcode. Test nullability, ARC, main-thread behavior and errors. Flag Swift-only generics, actors and value types for redesign |
| macOS Objective-C → Swift | Import the [Objective-C API into Swift](https://developer.apple.com/documentation/swift/importing-objective-c-into-swift) and replace one class behind a stable interface | Check selectors, delegate callbacks, ownership and deployment targets against existing XCTest fixtures |

- [ ] Report unsupported constructs and expected maintenance cost. Recommend keeping the existing language when the benefit is unclear. Require explicit approval to send code outside the selected environment.
- [ ] Run old and new code against the same fixtures in isolated jobs. Compare behavior, performance and build portability. Report untested cases, new dependencies and license changes. Never infer equivalence from compilation alone.
- [ ] Produce a reviewable PR per module with a compatibility shim, test results, feature switch and rollback instructions. Add future language pairs through the same provider contract.

**Release test.** A deliberately different result must block a passing status. Switching back restores the reference implementation without a data migration.

## Existing backlog

- [ ] Add progress and virtualized rows for very large accounts.
- [ ] On a README conflict, fetch the current SHA, compare old, current and proposed text, then request a new decision. Add a line diff and safe section editing for long READMEs.
- [ ] Translate an existing README while preserving code blocks, links and structure. Expand localization and tone controls.
- [ ] Evaluate additional [AI providers](AI-PROVIDERS.md) against quality, privacy, availability and cost. Keep fallback behavior explicit.
- [ ] Extend artwork discovery beyond known file paths and preview final binary changes at confirmation. Keep manual GitHub social card and Vercel avatar upload guidance.
