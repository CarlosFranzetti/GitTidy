# GitTidy: the owner's vision

Written down on 31 December 2026 from Los's own words, after a longer planning
document was lost. This is the **wish list**, not a commitment or a schedule.
What is actually built lives in [`memorystate.md`](../memorystate.md); the
agreed order of work lives in [`ROADMAP.md`](ROADMAP.md). Nothing here is
started until it has been planned and the owner has been asked about any big
change.

> "We are going to change the world and help people look their best."

## 1. Look and feel

- A very solid, simple, easy UI and UX: "sexy and very Apple macOS / iOS" in
  colour, spacing and usability.
- **Three different UI/UX options** to choose between, plus **themes**, **font
  choices** and **dark and light mode** in the options.
- Tables you can **drag columns to reorder**, **sort**, and **turn columns on
  or off**. Collapse or open each table, sub-table and repo when browsing the
  whole archive.
- **A/B/C/D everything:** for any generated item, 1 to 3 alternatives beside
  the original (A), easy to compare and pick.

## 2. Analysis

- Scan any repo, **even one with no README, docs or text files**, and work out
  what it is from the code and any other hints.
- When the AI is unsure, it **asks the user**. Or the user picks **Automatic
  mode** with **1 to 3 agents** that discuss, reason and agree between
  themselves.
- **Before any commit**, show the discussion and how the result was reached,
  and let the user **edit anything** before committing.

## 3. README and text generation

- Tone, one of: serious (pro), funny, cool, technical, stoned, psychosis.
- Emojis on or off.
- Images: on or off, a **number** of images, and a text field per image saying
  what it shows (main screen, logo, feature, screenshot…).
- Title style: colorful, serious, emojis, tips.
- Topics, badges ("shims"), README themes and styles.
- AI diagrams and tutorials, for the README and for docs.
- Flag dead links and unclear information; replace em and en dashes.

## 4. Graphics engine

- A **separate image-generation AI** (its own API key) for: favicon, logo,
  social preview artwork, Instagram promo posts, Reddit post images.
- **Screenshots** by running the app; **screen recordings** of the app in use,
  turned into **tutorial videos**; a generated **user manual**.
- "A whole graphics AI engine, to the best practice."

## 5. Exports, archive and printing

- **Zip** the old and new data and graphics (TidyPack), and save the whole
  current archive with a date and an `info.md`.
- **Printing the archive must be a formatted report, not a screenshot**:
  - Looks like a research analysis or an annual report.
  - **Header row reversed**: light text on a dark background (or the reverse),
    with the divider lines between header cells reversed too.
  - The whole table has its own **75% grey border**.
  - **Long text word-wraps and is left aligned.** Checkmarks and Yes/No are
    **centred**. Scores (000 to 100) and all numbers are **centred**.
  - **Every other row has a 20% fill** for readability.
  - The **first table has the 5 or 6 main columns**, each switchable on or off
    before printing.
  - When printing **one repo**, the rest of its data goes into **one or a few
    separate tables beneath** the main one.
  - **All tables the same width.**
  - Below the tables: a **summary**, **recommendations**, and **the order to
    clean things up in**.
- Full-colour and black-and-white **PDFs**, with diagrams or text only.

## 6. Promotion and posting

- Generate promos and quick-post to Instagram, TikTok, X, YouTube, Reddit and
  chosen subreddits, LinkedIn, email.
- Per-platform exports: Reddit, Instagram, Facebook, Vercel.
- Similar existing projects, with links and images, how they differ, how to
  stand out, and whether each is free, open source, subscription or paid.

## 7. Advice

- Every so often, an AI recommends **what to focus on** across the repos.
- Suggests **groupings to submit for grants, awards, competitions and jobs**,
  and helps draft applications and job-posting responses.
- Suggests **merging two repos** into a stronger app, or **splitting** one when
  part of it is off base.

## 8. Plugins and schedules

- A plugin system. Examples named: **Aikido** (security across one or more
  repos), code review and error checking, video, audio, images, diagrams, user
  guides with screenshots or video tutorials, promo generators per platform.
- **Schedules** that keep repos in order, the way a scheduled agent would.

## 9. AI keys

- End users can enter their own keys (ChatGPT/OpenAI, Claude, Gemini, others);
  otherwise GitTidy falls back to free OpenRouter models.
- A separate key for image generation.

## 10. How we work

- Built in Claude Code on the cloud computer, with **several subagents in
  parallel**: Claude manages, a Fable agent does the hardest work. The team is
  to act like former Apple engineers, old-school maths-nerd coders and academics.
- **Grill the owner before any big change.**
- Before building more, **blind-test the app** with agents on the owner's real
  repos (see `memorystate.md`, "Planned: agent blind test").
