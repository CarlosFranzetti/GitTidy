import type { Report } from './features/repos/health'
import { Docs } from './components/docs'
import { checked, remember, restore, syncScores, type Scan } from './lib/scans'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActionBar } from './components/action-bar'
import { Checklist } from './components/checklist'
import { ConfirmDialog, type PendingAction } from './components/confirm-dialog'
import { ReadmeCompare, type ComparePane } from './components/readme-compare'
import { ReadmeEditor } from './components/readme-editor'
import { DeployHelp } from './components/deploy-help'
import { PromoteStep } from './components/promote-step'
import { AnalysisPanel } from './components/analysis-panel'
import { analysisNotes, analyzeRepository, type RepoAnalysis } from './features/repos/analysis'
import type { QueuedAsset } from './features/promo/asset-paths'
import { openTidyPullRequest, tidyBranchName } from './features/github/pull-request'
import {
  buildPullRequestBody,
  buildTidyPack,
  tidyPackFileName,
  type QueuedChange,
} from './features/tidy/pack'
import { createZip } from './lib/zip'
import { downloadBlob } from './features/promo/rasterize'
import { RepoDashboard } from './components/repo-dashboard'
import { SettingsMenu } from './components/settings-menu'
import { Stepper } from './components/stepper'
import { Toast, type ToastTone } from './components/toast'
import { STEPS, type Step } from './lib/steps'
import { Button, Card, Muted, ScorePill, Spinner, TextArea, TextField } from './components/ui'
import { AiClientError, generateSuggestions } from './features/ai/client'
import type { AiSuggestions, GenerationMode } from './features/ai/types'
import {
  fetchRepositories,
  fetchRepositoryContextText,
  fetchRepositoryDetails,
  fetchRepositoryReadme,
  fetchRepositoryTree,
  fetchViewer,
  GitHubClientError,
  updateRepositoryMetadata,
  updateRepositoryReadme,
} from './features/github/client'
import { normalizeGitHubRepo } from './features/github/normalize'
import {
  PROMPT_CHAR_LIMIT,
  splitFullName,
  toGenerationInput,
  TONE_IDS,
  toToneString,
  type ToneId,
} from './features/repos/prompt'
import { countWords, scoreRepository } from './features/repos/scoring'
import { sanitizeBrandStyle, type BrandStyle } from './features/promo/brand'
import { copyText } from './lib/clipboard'
import { applyFont, resolveFont, type FontChoice } from './lib/fonts'
import { readStored, removeStored, writeStored } from './lib/storage'
import { applyTheme, resolveTheme, type Theme } from './lib/theme'
import { DEFAULT_LANGUAGE, LANGUAGES, type Language } from './lib/languages'
import type { RepoRecord } from './types/repo'

const TOKEN_KEY = 'gittidy.github-token'
const THEME_KEY = 'gittidy.theme'
const FONT_KEY = 'gittidy.font'
const LANGUAGE_KEY = 'gittidy.language'
/** The owner's answers to the analysis questions; the repo's full name is appended. */
const ANSWERS_KEY_PREFIX = 'gittidy.answers.'

function readAnswers(fullName: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(readStored(ANSWERS_KEY_PREFIX + fullName) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === 'string'),
    )
  } catch {
    return {}
  }
}

type AnalysisState = { repoId: number; result: RepoAnalysis | null; isLoading: boolean; error: string }
/** Per-repo style for generated promo images; the repo's full name is appended. */
const BRAND_KEY_PREFIX = 'gittidy.brand.'

function readBrandStyle(repo: RepoRecord): BrandStyle {
  let stored: unknown = null
  try {
    stored = JSON.parse(readStored(BRAND_KEY_PREFIX + repo.fullName) ?? 'null')
  } catch {
    // A corrupt entry falls back to the defaults.
  }
  return sanitizeBrandStyle(stored, repo)
}

type ActiveRepo = {
  repo: RepoRecord
  readme: string
  readmePath?: string
  readmeSha?: string
  /** Digest of config and docs files, used when there is no README. */
  codeContext: string
  isLoading: boolean
}

type WriteSelection = {
  readme: boolean
  description: boolean
  topics: boolean
  homepage: boolean
}

type WriteMode = 'pull-request' | 'direct'

const NOTHING_SELECTED: WriteSelection = {
  readme: false,
  description: false,
  topics: false,
  homepage: false,
}

/**
 * Reads the OAuth handoff from the URL fragment.
 *
 * The callback returns the token in the fragment rather than the query string,
 * so it never reaches a server log, a Referer header or an analytics pageview.
 */
function readAuthFragment() {
  if (typeof window === 'undefined') return { token: '', error: '' }

  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash
  const params = new URLSearchParams(hash)

  return {
    token: params.get('github_token') ?? '',
    error: params.get('error') ?? '',
  }
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => resolveTheme(readStored(THEME_KEY)))
  const [font, setFont] = useState<FontChoice>(() => resolveFont(readStored(FONT_KEY)))

  const [githubToken, setGithubToken] = useState(() => {
    const fromUrl = readAuthFragment().token
    return fromUrl || readStored(TOKEN_KEY) || ''
  })
  const [viewerName, setViewerName] = useState('')

  const [repos, setRepos] = useState<RepoRecord[]>([])
  const [activeRepo, setActiveRepo] = useState<ActiveRepo | null>(null)
  const [generated, setGenerated] = useState<AiSuggestions | null>(null)

  const [step, setStep] = useState<Step>('pick')
  const [pane, setPane] = useState<ComparePane>('current')

  const [writeSelection, setWriteSelection] = useState<WriteSelection>(NOTHING_SELECTED)
  const [draftDescription, setDraftDescription] = useState('')
  const [draftTopics, setDraftTopics] = useState('')
  const [draftHomepage, setDraftHomepage] = useState('')

  const [language, setLanguage] = useState<Language>(
    () => (readStored(LANGUAGE_KEY) as Language | null) ?? DEFAULT_LANGUAGE,
  )
  const [expanded, setExpanded] = useState<ComparePane | null>(null)
  const [tone, setTone] = useState<ToneId>('fun')
  const [sampleAllowed, setSampleAllowed] = useState(false)
  const [notes, setNotes] = useState('')
  const [refinement, setRefinement] = useState('')

  const [isLoadingRepos, setIsLoadingRepos] = useState(false)
  const [busy, setBusy] = useState<'' | 'generate' | 'metadata' | 'refine'>('')
  const [isWriting, setIsWriting] = useState(false)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  /** Images added from Promote; they ride in the same pull request as the README. */
  const [snapshot, setSnapshot] = useState<Map<string, Report>>()
  const [docs, setDocs] = useState<Record<string, string>>({})
  const [scans, setScans] = useState<Record<number, Scan>>({})
  const [queuedAssets, setQueuedAssets] = useState<QueuedAsset[]>([])
  const [analysis, setAnalysis] = useState<AnalysisState | null>(null)
  const [isAnalysisOpen, setIsAnalysisOpen] = useState(false)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  /** A pull request is the default: nothing lands on the default branch until the owner merges. */
  const [writeMode, setWriteMode] = useState<WriteMode>('pull-request')

  const [toast, setToast] = useState<{ message: string; tone: ToastTone } | null>(() => {
    const error = readAuthFragment().error
    return error ? { message: error, tone: 'error' } : null
  })
  const [debugRaw, setDebugRaw] = useState<string | null>(null)
  /** Edited promo styles by repo full name; anything absent is read from storage. */
  const [brandStyles, setBrandStyles] = useState<Record<string, BrandStyle>>({})

  /** Guards against a slow request for a previously selected repo landing late. */
  const selectionRef = useRef(0)
  const inFlightRef = useRef<AbortController | null>(null)
  /** The running AI request. Its draft belongs to one repo and must not outlive it. */
  const generationRef = useRef<AbortController | null>(null)
  /** Pending digest for a repo with no README, so generation can wait for it. */
  const codeContextRef = useRef<Promise<string> | null>(null)

  const notify = useCallback((message: string, tone: ToastTone = 'error') => {
    setToast({ message, tone })
  }, [])

  useEffect(() => {
    applyTheme(theme)
    writeStored(THEME_KEY, theme)

    if (theme !== 'system' || !window.matchMedia) return

    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme('system')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [theme])

  useEffect(() => {
    applyFont(font)
    writeStored(FONT_KEY, font)
  }, [font])

  useEffect(() => {
    writeStored(LANGUAGE_KEY, language)
  }, [language])

  // Persist the token handed over in the fragment, then scrub the URL.
  useEffect(() => {
    const { token, error } = readAuthFragment()
    if (!token && !error) return

    if (token) writeStored(TOKEN_KEY, token)
    window.history.replaceState({}, '', window.location.pathname + window.location.search)
  }, [])

  useEffect(() => {
    if (!toast || toast.tone !== 'success') return
    const timer = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const cancelGeneration = useCallback(() => {
    generationRef.current?.abort()
    generationRef.current = null
    setBusy('')
  }, [])

  const queueForSelection = (repoId: number, asset: QueuedAsset) => {
    if (inFlightRef.current?.signal.aborted || activeId.current !== repoId) return
    setQueuedAssets((current) => [...current.filter((item) => item.path !== asset.path), asset])
  }
  const activeId = useRef<number | null>(null)
  const accountRequest = useRef(0)
  const saveScan = useCallback(
    (repo: RepoRecord, scan: Scan) => {
      if (scan.tags === undefined) {
        const prior = restore(viewerName, [repo])[repo.id]
        if (prior?.tags !== undefined) scan = { ...scan, tags: prior.tags }
      }
      setScans((prev) => ({ ...prev, [repo.id]: scan }))
      setRepos((prev) => prev.map((r) => (r.id === repo.id ? checked(repo, scan) : r)))
      if (!remember(viewerName, repo.id, scan)) notify('Browser storage full. This scan is temporary.')
      if (readStored('gittidy.sync.' + viewerName) === 'yes') {
        void syncScores(githubToken, [{ id: repo.id, updatedAt: scan.updatedAt, words: scan.words }]).catch(
          () => notify('Cloud sync unavailable. Using this browser.'),
        )
      }
    },
    [viewerName, githubToken, notify],
  )

  const loadRepos = useCallback(
    async (token: string) => {
      const requestId = ++accountRequest.current
      setIsLoadingRepos(true)

      try {
        const [viewer, repoResponses] = await Promise.all([fetchViewer(token), fetchRepositories(token)])

        if (requestId !== accountRequest.current) return
        setViewerName(viewer.login || viewer.name || '')
        const list = repoResponses.map((r) => normalizeGitHubRepo(r))
        const cached = restore(viewer.login, list)
        if (readStored('gittidy.sync.' + viewer.login) === 'yes') {
          try {
            const rows = await syncScores(token, [])
            for (const row of rows) {
              const repo = list.find((r) => r.id === row.id)
              if (repo && repo.updatedAt === row.updatedAt && !cached[row.id])
                cached[row.id] = { ...row, checkedAt: '', paths: [], truncated: true }
            }
          } catch {
            notify('Cloud sync unavailable. Using this browser.')
          }
        }
        if (requestId !== accountRequest.current) return
        setScans(cached)
        setRepos(list.map((r) => (cached[r.id] ? checked(r, cached[r.id]) : r)))
      } catch (error) {
        notify(errorMessage(error, 'Could not load your repositories.'))
        // A rejected token never recovers, so return to the sign-in screen
        // instead of showing an empty account.
        if (error instanceof GitHubClientError && error.status === 401) {
          removeStored(TOKEN_KEY)
          setGithubToken('')
        }
      } finally {
        if (requestId === accountRequest.current) setIsLoadingRepos(false)
      }
    },
    [notify],
  )

  useEffect(() => {
    if (!githubToken) return
    // Fetching on token change is exactly the "sync with an external system"
    // case effects exist for; the loading flag it sets is unavoidable.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadRepos(githubToken)
  }, [githubToken, loadRepos])

  const selectRepo = useCallback(
    async (repo: RepoRecord) => {
      if (!githubToken) return

      inFlightRef.current?.abort()
      const controller = new AbortController()
      inFlightRef.current = controller
      cancelGeneration()
      codeContextRef.current = null

      activeId.current = repo.id
      const selectionId = ++selectionRef.current
      const isCurrent = () => selectionRef.current === selectionId

      setGenerated(null)
      setWriteSelection(NOTHING_SELECTED)
      setQueuedAssets([])
      setDocs({})
      setAnalysis({ repoId: repo.id, result: null, isLoading: true, error: '' })
      setAnswers(readAnswers(repo.fullName))
      setRefinement('')
      setNotes('')
      setSampleAllowed(false)
      setPane('current')
      setExpanded(null)
      setDebugRaw(null)
      setDraftDescription(repo.description)
      setDraftTopics(repo.topics.join(', '))
      setDraftHomepage(repo.homepage)
      setActiveRepo({ repo, readme: '', codeContext: '', isLoading: true })
      setStep('review')

      const { owner, name } = splitFullName(repo.fullName)

      try {
        const [details, readme] = await Promise.all([
          fetchRepositoryDetails(owner, name, githubToken, controller.signal),
          fetchRepositoryReadme(owner, name, githubToken, controller.signal),
        ])

        if (!isCurrent()) return

        const readmeText = readme?.decodedContent ?? ''
        const normalized = normalizeGitHubRepo(details, countWords(readmeText))

        setDraftDescription(normalized.description)
        setDraftTopics(normalized.topics.join(', '))
        setDraftHomepage(normalized.homepage)
        setActiveRepo({
          repo: normalized,
          readme: readmeText,
          readmePath: readme?.path,
          readmeSha: readme?.sha,
          codeContext: '',
          isLoading: false,
        })
        setRepos((current) => current.map((item) => (item.id === normalized.id ? normalized : item)))

        // The analysis reads only the file tree, so it never delays the README pane.
        void fetchRepositoryTree(owner, name, details.default_branch, githubToken, controller.signal)
          .then((tree) => {
            if (!isCurrent()) return
            saveScan(normalized, {
              words: normalized.readmeWordCount,
              updatedAt: normalized.updatedAt,
              checkedAt: new Date().toISOString(),
              paths: tree.entries.map((e) => e.path),
              truncated: tree.isTruncated,
            })
            setAnalysis({
              repoId: normalized.id,
              result: analyzeRepository(normalized, tree.entries, readmeText, {
                isTreeTruncated: tree.isTruncated,
              }),
              isLoading: false,
              error: '',
            })
          })
          .catch(() => {
            if (!isCurrent() || controller.signal.aborted) return
            setAnalysis({
              repoId: normalized.id,
              // Still useful without the tree: description, topics and README rules apply.
              result: analyzeRepository(normalized, [], readmeText),
              isLoading: false,
              error: 'Could not read the file list, so file checks are missing.',
            })
          })

        // With no README, fall back to a digest of the repo's config and docs
        // so the model has something real to work from.
        if (countWords(readmeText) < 20) {
          const digest = fetchRepositoryContextText(
            owner,
            name,
            details.default_branch,
            githubToken,
            controller.signal,
          ).catch(() => '')
          codeContextRef.current = digest

          void digest.then((context) => {
            if (isCurrent()) {
              setActiveRepo((current) => (current ? { ...current, codeContext: context } : current))
            }
          })
        }
      } catch (error) {
        if (controller.signal.aborted || !isCurrent()) return
        notify(errorMessage(error, 'Could not load that repository.'))
        setActiveRepo((current) => (current ? { ...current, isLoading: false } : current))
      }
    },
    [cancelGeneration, githubToken, notify, saveScan],
  )

  const runGeneration = useCallback(
    async (mode: GenerationMode, refinementInput?: string) => {
      if (!activeRepo || activeRepo.isLoading) return

      // A generated README replaces the whole file, so one that would be cut
      // short is refused: whatever got cut would be missing from the result.
      const isRewrite = mode === 'full' && !refinementInput
      if (isRewrite && activeRepo.readme.trim().length > PROMPT_CHAR_LIMIT) {
        notify(
          'This README is too long to rewrite without losing parts of it. You can still suggest a description and topics.',
        )
        return
      }

      const job = mode === 'metadata' ? 'metadata' : refinementInput ? 'refine' : 'generate'
      const controller = new AbortController()
      generationRef.current = controller
      setBusy(job)
      setDebugRaw(null)

      try {
        const sourceText = sampleAllowed
          ? activeRepo.codeContext || (await codeContextRef.current) || activeRepo.readme
          : activeRepo.readme
        if (controller.signal.aborted) return

        const response = await generateSuggestions(
          {
            // Refining works from the draft alone, so the original stays out of the request.
            repos: [toGenerationInput(activeRepo.repo, refinementInput ? '' : sourceText)],
            mode,
            ...(language !== DEFAULT_LANGUAGE ? { language } : {}),
            context: {
              projectGoal:
                mode === 'metadata'
                  ? 'Write an accurate GitHub description and topics for this repository.'
                  : 'Make this repository clear, clickable, and portfolio-ready.',
              audience: 'students, recruiters, collaborators, and indie builders',
              deployTarget: draftHomepage || activeRepo.repo.homepage || 'Vercel if this is a web app',
              tone: toToneString(tone),
              extraNotes:
                [
                  analysisNotes(
                    analysis?.repoId === activeRepo.repo.id ? analysis.result : null,
                    answers,
                    1100,
                  ),
                  notes.trim() ? `User notes: ${notes.trim()}` : '',
                ]
                  .filter(Boolean)
                  .join('\n') ||
                'Do not invent features. Use only the repository metadata and existing README.',
            },
            ...(refinementInput && generated ? { refinementInput, currentReadmeMd: generated.readmeMd } : {}),
          },
          { token: githubToken, signal: controller.signal },
        )
        if (controller.signal.aborted) return

        const preview = response.previews[0]
        if (!preview) {
          notify('The AI returned no suggestions. Try again.')
          return
        }

        setGenerated((current) =>
          mode === 'metadata' && current ? { ...current, ...preview, readmeMd: current.readmeMd } : preview,
        )

        if (preview.description) setDraftDescription(preview.description)
        if (preview.topics.length > 0) setDraftTopics(preview.topics.join(', '))
        // The homepage is deliberately never prefilled from the model. A
        // suggested URL is a guess, and writing a dead link to GitHub is worse
        // than leaving the field empty.

        setWriteSelection((current) => ({
          // Drafting metadata must not untick a README draft already chosen.
          readme: mode === 'full' || current.readme,
          description: Boolean(preview.description),
          topics: preview.topics.length > 0,
          homepage: false,
        }))

        if (mode === 'full') setPane('generated')
        setRefinement('')
        notify(
          mode === 'metadata'
            ? 'Description and topics drafted.'
            : refinementInput
              ? 'README refined.'
              : 'README generated.',
          'success',
        )
      } catch (error) {
        if (controller.signal.aborted) return
        if (error instanceof AiClientError && error.rawContent) {
          setDebugRaw(error.rawContent)
          notify('The AI response could not be parsed. Try generating again.')
        } else {
          notify(errorMessage(error, 'AI generation failed.'))
        }
      } finally {
        // A cancelled run already cleared this, and a newer one may own it.
        if (generationRef.current === controller) {
          generationRef.current = null
          setBusy('')
        }
      }
    },
    [
      sampleAllowed,
      activeRepo,
      analysis,
      answers,
      draftHomepage,
      generated,
      githubToken,
      language,
      notes,
      notify,
      tone,
    ],
  )

  function toggleSelection(field: keyof WriteSelection) {
    setWriteSelection((current) => ({ ...current, [field]: !current[field] }))
  }

  const parsedTopics = draftTopics
    .split(',')
    .map((topic) => topic.trim().toLowerCase())
    .filter(Boolean)

  const extras = [
    ...queuedAssets,
    ...Object.entries(docs).map(([path, content]) => ({
      path,
      label: path,
      bytes: new TextEncoder().encode(content),
      before: null,
    })),
  ]
  const selectedCount = Object.values(writeSelection).filter(Boolean).length + extras.length

  /** Everything ticked on the Apply step, as files and settings, for the pull request and the TidyPack. */
  function collectChanges(): QueuedChange[] {
    if (!activeRepo) return []
    const changes: QueuedChange[] = []
    if (writeSelection.readme && generated) {
      changes.push({
        kind: 'file',
        path: activeRepo.readmePath || 'README.md',
        label: 'README',
        before: activeRepo.readme || null,
        after: generated.readmeMd,
      })
    }
    for (const asset of extras) {
      changes.push({
        kind: 'file',
        path: asset.path,
        label: asset.label,
        before: asset.before ?? null,
        after: asset.bytes,
      })
    }
    if (writeSelection.description) {
      changes.push({
        kind: 'setting',
        field: 'description',
        label: 'Description',
        before: activeRepo.repo.description,
        after: draftDescription,
      })
    }
    if (writeSelection.topics) {
      changes.push({
        kind: 'setting',
        field: 'topics',
        label: 'Topics',
        before: activeRepo.repo.topics.join(', '),
        after: parsedTopics.join(', '),
      })
    }
    if (writeSelection.homepage) {
      changes.push({
        kind: 'setting',
        field: 'homepage',
        label: 'Homepage',
        before: activeRepo.repo.homepage,
        after: draftHomepage.trim(),
      })
    }
    return changes
  }

  function downloadTidyPack() {
    if (!activeRepo) return
    const changes = collectChanges()
    if (changes.length === 0) {
      notify('Tick or add at least one change first.')
      return
    }
    const zip = createZip(buildTidyPack(activeRepo.repo.fullName, changes))
    downloadBlob(new Blob([zip], { type: 'application/zip' }), tidyPackFileName(activeRepo.repo.name))
  }

  function requestApply() {
    if (!activeRepo || selectedCount === 0) return

    const { owner, name } = splitFullName(activeRepo.repo.fullName)
    const items: string[] = []

    const isPullRequest = extras.length > 0 || writeMode === 'pull-request'
    const changes = collectChanges()
    const files = changes.filter((change) => change.kind === 'file')

    if (writeSelection.readme) {
      items.push(
        isPullRequest
          ? 'README.md → new version, in a pull request'
          : 'Replace README.md with the generated version',
      )
    }
    for (const asset of extras) items.push(`${asset.path} → included, in a pull request`)
    if (writeSelection.description) items.push(`Description → "${draftDescription}"`)
    if (writeSelection.topics) items.push(`Topics → ${parsedTopics.join(', ') || 'none'}`)
    if (writeSelection.homepage) items.push(`Homepage → ${draftHomepage || 'cleared'}`)

    // Survives a retry from the same dialog, where a second README write would
    // send the replaced SHA and be refused.
    let isReadmeWritten = false
    let pullRequestUrl = ''

    setPendingAction({
      title: `Write to ${activeRepo.repo.fullName}?`,
      items,
      note:
        isPullRequest && files.length > 0
          ? 'File changes go into one pull request; nothing reaches the default branch until you merge it. Description, topics and homepage are repo settings, so they change now.'
          : undefined,
      confirmLabel: `Apply ${selectedCount} change${selectedCount === 1 ? '' : 's'}`,
      run: async () => {
        if (isPullRequest && files.length > 0 && !pullRequestUrl) {
          const opened = await openTidyPullRequest({
            owner,
            repo: name,
            token: githubToken,
            baseBranch: activeRepo.repo.defaultBranch,
            branchName: tidyBranchName(),
            title: `Tidy up ${activeRepo.repo.name} with GitTidy`,
            body: buildPullRequestBody(activeRepo.repo.fullName, changes),
            commitMessage: `Tidy up ${files.map((file) => file.label).join(', ')} with GitTidy`,
            files: files.map((file) => ({
              path: file.path,
              content: file.after,
              createOnly: Object.hasOwn(docs, file.path),
            })),
          })
          pullRequestUrl = opened.url
          // The pull request holds the files now; a retry must not open a second one.
          isReadmeWritten = true
          setWriteSelection((current) => ({ ...current, readme: false }))
          setQueuedAssets([])
          setDocs({})
        }

        if (!isPullRequest && writeSelection.readme && generated && !isReadmeWritten) {
          const written = await updateRepositoryReadme({
            owner,
            repo: name,
            token: githubToken,
            content: generated.readmeMd,
            path: activeRepo.readmePath,
            sha: activeRepo.readmeSha,
          })
          isReadmeWritten = true

          // Recorded now so that, if the settings below fail, the app already
          // knows the README landed and will not try to write it again.
          setActiveRepo((current) =>
            current
              ? {
                  ...current,
                  readme: generated.readmeMd,
                  readmePath: written.content?.path ?? current.readmePath,
                  readmeSha: written.content?.sha ?? current.readmeSha,
                }
              : current,
          )
          setWriteSelection((current) => ({ ...current, readme: false }))
        }

        // Only selected fields are sent. Omitted keys mean "leave unchanged" —
        // passing a cached value would silently revert edits made elsewhere.
        if (writeSelection.description || writeSelection.topics || writeSelection.homepage) {
          try {
            await updateRepositoryMetadata({
              owner,
              repo: name,
              token: githubToken,
              ...(writeSelection.description ? { description: draftDescription } : {}),
              ...(writeSelection.topics ? { topics: parsedTopics } : {}),
              ...(writeSelection.homepage ? { homepage: draftHomepage.trim() } : {}),
            })
          } catch (error) {
            if (!isReadmeWritten) throw error
            throw new Error(
              `${pullRequestUrl ? `The pull request is open (${pullRequestUrl})` : 'The README was written'}, but the rest failed. ${errorMessage(error, '')}`.trim(),
              { cause: error },
            )
          }
        }

        await selectRepo(activeRepo.repo)
        return pullRequestUrl ? `Pull request opened: ${pullRequestUrl}` : undefined
      },
    })
  }

  async function runPendingAction() {
    if (!pendingAction) return

    setIsWriting(true)
    try {
      const message = await pendingAction.run()
      setPendingAction(null)
      notify(message || 'Changes written to GitHub.', 'success')
      setStep('review')
    } catch (error) {
      notify(errorMessage(error, 'The GitHub write failed.'))
    } finally {
      setIsWriting(false)
    }
  }

  async function handleCopy() {
    if (!generated?.readmeMd) return
    try {
      await copyText(generated.readmeMd)
      notify('README copied to clipboard.', 'success')
    } catch {
      notify('Could not access the clipboard. Use Download instead.')
    }
  }

  function handleDownload() {
    if (!generated?.readmeMd) return

    const blob = new Blob([generated.readmeMd], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${activeRepo?.repo.name ?? 'README'}.md`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    // Revoking immediately can cancel the download in Safari.
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  function disconnect() {
    accountRequest.current++
    selectionRef.current++
    inFlightRef.current?.abort()
    cancelGeneration()
    removeStored(TOKEN_KEY)
    setGithubToken('')
    setSnapshot(undefined)
    setScans({})
    setQueuedAssets([])
    setDocs({})
    setViewerName('')
    setRepos([])
    setActiveRepo(null)
    setGenerated(null)
    setStep('pick')
  }

  const currentAnalysis = activeRepo && analysis?.repoId === activeRepo.repo.id ? analysis : null

  // Live score reflecting unsaved drafts, so the health panel responds as you type.
  const liveScore = activeRepo
    ? scoreRepository({
        description: writeSelection.description ? draftDescription : activeRepo.repo.description,
        homepage: writeSelection.homepage ? draftHomepage : activeRepo.repo.homepage,
        topics: writeSelection.topics ? parsedTopics : activeRepo.repo.topics,
        readmeWordCount:
          writeSelection.readme && generated
            ? countWords(generated.readmeMd)
            : activeRepo.repo.readmeWordCount,
      })
    : null

  // Promote needs only a repo, not a generated draft, so it unlocks with Review.
  const reachable: Step[] = activeRepo
    ? generated || extras.length
      ? STEPS.map((s) => s.id)
      : ['pick', 'review', 'promote']
    : ['pick']

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 sm:px-6">
      <Header
        viewerName={viewerName}
        hasToken={Boolean(githubToken)}
        theme={theme}
        font={font}
        onThemeChange={setTheme}
        onFontChange={setFont}
        onDisconnect={disconnect}
      />

      {toast ? <Toast message={toast.message} tone={toast.tone} onDismiss={() => setToast(null)} /> : null}

      {!githubToken ? (
        <SignedOut />
      ) : (
        <main className="flex flex-1 flex-col pb-2">
          {/* Wraps rather than overflowing once the stepper and repo name no
              longer fit side by side on a very narrow screen. */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <Stepper
              current={step}
              reachable={reachable}
              onNavigate={(next) => {
                if (next === 'pick') {
                  cancelGeneration()
                  selectionRef.current++
                  inFlightRef.current?.abort()
                  setActiveRepo(null)
                }
                setStep(next)
              }}
            />
            {activeRepo ? (
              <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
                <span className="truncate text-sm font-medium">{activeRepo.repo.name}</span>
                <ScorePill score={liveScore?.score ?? activeRepo.repo.score} />
              </span>
            ) : null}
          </div>

          {step === 'pick' || !activeRepo ? (
            <Card className="animate-rise flex-1 p-4 sm:p-5">
              <RepoDashboard
                snapshot={snapshot}
                setSnapshot={setSnapshot}
                githubToken={githubToken}
                scans={scans}
                onScan={saveScan}
                repos={repos}
                activeRepoId={activeRepo?.repo.id ?? null}
                isLoading={isLoadingRepos}
                onSelect={(repo) => void selectRepo(repo)}
                onRefresh={() => void loadRepos(githubToken)}
              />
            </Card>
          ) : step === 'review' ? (
            <>
              {activeRepo.repo.readmeWordCount < 20 && !activeRepo.isLoading && (
                <div className="mb-2 text-xs">
                  <label className="flex min-h-10 items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={!activeRepo.codeContext}
                      checked={sampleAllowed}
                      onChange={(e) => setSampleAllowed(e.target.checked)}
                    />{' '}
                    Include project docs, config and entry point excerpts in AI requests
                  </label>
                  <details>
                    <summary className="cursor-pointer underline">Review sample before generating</summary>
                    <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all">
                      {activeRepo.codeContext || activeRepo.readme || 'No sample available yet'}
                    </pre>
                  </details>
                </div>
              )}
              <Docs
                token={githubToken}
                key={activeRepo.repo.id}
                repo={activeRepo.repo}
                paths={scans[activeRepo.repo.id]?.truncated ? undefined : scans[activeRepo.repo.id]?.paths}
                readme={generated?.readmeMd || activeRepo.readme}
                selected={docs}
                onChange={setDocs}
                onReadme={(value: string) => {
                  setGenerated({
                    ...generated,
                    repoName: activeRepo.repo.name,
                    description: draftDescription,
                    topics: parsedTopics,
                    deploySuggestion: '',
                    readmeMd: value,
                    model: 'local editor',
                  })
                  setWriteSelection((prev) => ({ ...prev, readme: true }))
                  setPane('generated')
                }}
              />
              <ReviewStep
                problemCount={currentAnalysis?.result?.problems.length}
                onOpenAnalysis={() => setIsAnalysisOpen(true)}
                activeRepo={activeRepo}
                generated={generated}
                busy={busy}
                pane={pane}
                tone={tone}
                notes={notes}
                refinement={refinement}
                checklist={liveScore?.checklist ?? activeRepo.repo.checklist}
                score={liveScore?.score ?? activeRepo.repo.score}
                debugRaw={debugRaw}
                language={language}
                onLanguageChange={setLanguage}
                onExpand={setExpanded}
                onPaneChange={setPane}
                onToneChange={setTone}
                onNotesChange={setNotes}
                onRefinementChange={setRefinement}
                onGenerate={() => void runGeneration('full')}
                onGenerateMetadata={() => void runGeneration('metadata')}
                onRefine={() => void runGeneration('full', refinement.trim())}
                onDismissDebug={() => setDebugRaw(null)}
                onContinue={() => setStep('apply')}
                onCopy={() => void handleCopy()}
                onDownload={handleDownload}
              />
            </>
          ) : step === 'promote' ? (
            <PromoteStep
              key={activeRepo.repo.id}
              repo={activeRepo.repo}
              token={githubToken}
              style={brandStyles[activeRepo.repo.fullName] ?? readBrandStyle(activeRepo.repo)}
              onStyleChange={(next) => {
                const { fullName } = activeRepo.repo
                setBrandStyles((current) => ({ ...current, [fullName]: next }))
                writeStored(BRAND_KEY_PREFIX + fullName, JSON.stringify(next))
              }}
              onBack={() => setStep(generated || extras.length ? 'apply' : 'review')}
              notify={notify}
              queuedPaths={queuedAssets.map((asset) => asset.path)}
              onQueueAsset={(asset) => queueForSelection(activeRepo.repo.id, asset)}
            />
          ) : (
            <ApplyStep
              repo={activeRepo.repo}
              generated={generated}
              selection={writeSelection}
              description={draftDescription}
              topics={draftTopics}
              homepage={draftHomepage}
              parsedTopics={parsedTopics}
              selectedCount={selectedCount}
              onToggle={toggleSelection}
              onDescriptionChange={setDraftDescription}
              onTopicsChange={setDraftTopics}
              onHomepageChange={setDraftHomepage}
              onBack={() => setStep('review')}
              onApply={requestApply}
              writeMode={extras.length ? 'pull-request' : writeMode}
              onWriteModeChange={setWriteMode}
              queuedAssets={extras}
              onRemoveAsset={(path) => {
                setDocs((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => k !== path)))
                setQueuedAssets((current) => current.filter((asset) => asset.path !== path))
              }}
              onDownloadPack={downloadTidyPack}
            />
          )}
        </main>
      )}

      {isAnalysisOpen && activeRepo ? (
        <AnalysisPanel
          repoName={activeRepo.repo.name}
          description={activeRepo.repo.description}
          analysis={currentAnalysis?.result ?? null}
          isLoading={currentAnalysis?.isLoading ?? true}
          error={currentAnalysis?.error ?? ''}
          answers={answers}
          onAnswer={(question, answer) => {
            const next = { ...answers, [question]: answer }
            setAnswers(next)
            writeStored(ANSWERS_KEY_PREFIX + activeRepo.repo.fullName, JSON.stringify(next))
          }}
          onClose={() => setIsAnalysisOpen(false)}
        />
      ) : null}

      {expanded && activeRepo ? (
        <ReadmeEditor
          title={expanded === 'current' ? 'Current README' : 'Generated README'}
          value={
            expanded === 'current' ? activeRepo.readme || activeRepo.codeContext : (generated?.readmeMd ?? '')
          }
          onSave={
            expanded === 'generated' && generated
              ? (value) => {
                  setGenerated({ ...generated, readmeMd: value })
                  setWriteSelection((current) => ({ ...current, readme: true }))
                  notify('README draft updated.', 'success')
                }
              : undefined
          }
          onClose={() => setExpanded(null)}
        />
      ) : null}

      {pendingAction ? (
        <ConfirmDialog
          action={pendingAction}
          isWriting={isWriting}
          onCancel={() => setPendingAction(null)}
          onConfirm={() => void runPendingAction()}
        />
      ) : null}
    </div>
  )
}

function Header({
  viewerName,
  hasToken,
  theme,
  font,
  onThemeChange,
  onFontChange,
  onDisconnect,
}: {
  viewerName: string
  hasToken: boolean
  theme: Theme
  font: FontChoice
  onThemeChange: (theme: Theme) => void
  onFontChange: (font: FontChoice) => void
  onDisconnect: () => void
}) {
  return (
    <header className="flex items-center justify-between gap-3 py-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <img
          src="/gittidy-mark.png"
          alt=""
          aria-hidden="true"
          width={36}
          height={36}
          className="h-9 w-9 shrink-0 rounded-xl"
        />
        <span className="truncate text-base font-semibold tracking-tight">GitTidy</span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <SettingsMenu
          login={viewerName}
          theme={theme}
          font={font}
          onThemeChange={onThemeChange}
          onFontChange={onFontChange}
        />
        {hasToken ? (
          <Button onClick={onDisconnect} title="Sign out of GitHub">
            <span className="max-w-28 truncate">@{viewerName || 'GitHub'}</span>
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={() => {
              window.location.href = '/api/github/oauth/start'
            }}
          >
            Sign in
          </Button>
        )}
      </div>
    </header>
  )
}

function SignedOut() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-2 py-12 text-center">
      <img
        src="/GitTidyLogo.png"
        alt="GitTidy"
        width={160}
        height={160}
        className="h-40 w-40 rounded-[2rem] shadow-xl shadow-violet-600/20"
      />
      <h1 className="mt-7 max-w-sm text-3xl font-bold tracking-tight sm:text-4xl">
        Polish the repo before anyone clicks it.
      </h1>
      <p className="mt-3 max-w-sm text-base leading-relaxed">
        <Muted>
          GitTidy scores your repositories, drafts a better README, description and topics, then writes back
          only the parts you tick.
        </Muted>
      </p>
      <Button
        variant="primary"
        className="mt-7 px-6"
        onClick={() => {
          window.location.href = '/api/github/oauth/start'
        }}
      >
        Sign in with GitHub
      </Button>
      <p className="mt-4 max-w-xs text-xs">
        <Muted>Nothing is written to GitHub without an explicit confirmation.</Muted>
      </p>
    </main>
  )
}

function ReviewStep({
  problemCount,
  onOpenAnalysis,
  activeRepo,
  generated,
  busy,
  pane,
  tone,
  notes,
  refinement,
  checklist,
  score,
  debugRaw,
  language,
  onLanguageChange,
  onExpand,
  onPaneChange,
  onToneChange,
  onNotesChange,
  onRefinementChange,
  onGenerate,
  onGenerateMetadata,
  onRefine,
  onDismissDebug,
  onContinue,
  onCopy,
  onDownload,
}: {
  activeRepo: ActiveRepo
  generated: AiSuggestions | null
  busy: '' | 'generate' | 'metadata' | 'refine'
  pane: ComparePane
  tone: ToneId
  notes: string
  refinement: string
  checklist: RepoRecord['checklist']
  score: number
  problemCount?: number
  onOpenAnalysis: () => void
  debugRaw: string | null
  language: Language
  onLanguageChange: (language: Language) => void
  onExpand: (pane: ComparePane) => void
  onPaneChange: (pane: ComparePane) => void
  onToneChange: (tone: ToneId) => void
  onNotesChange: (value: string) => void
  onRefinementChange: (value: string) => void
  onGenerate: () => void
  onGenerateMetadata: () => void
  onRefine: () => void
  onDismissDebug: () => void
  onContinue: () => void
  onCopy: () => void
  onDownload: () => void
}) {
  const isBusy = busy !== ''

  return (
    <div className="animate-rise flex flex-1 flex-col">
      <Card className="flex-1 p-3 sm:p-5">
        {/* On phones the README leads and the controls follow, so the thing
            the user came to read is on the first screen. The sidebar returns to
            the left at xl, where there is room for both. */}
        <div className="grid gap-4 xl:grid-cols-[260px_1fr]">
          <div className="order-2 space-y-3 xl:order-1">
            <Checklist
              checklist={checklist}
              // Once there are drafts: the repo as it is now → with the ticked drafts applied.
              score={generated ? activeRepo.repo.score : score}
              scoreAfter={generated ? score : undefined}
              problemCount={problemCount}
              onOpenAnalysis={onOpenAnalysis}
            />

            <details className="rounded-2xl border border-slate-200 dark:border-white/10">
              <summary className="flex min-h-11 cursor-pointer list-none items-center px-4 text-sm font-medium">
                Generation options
              </summary>
              <div className="space-y-3 px-4 pb-4">
                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.12em]">
                    <Muted>Tone</Muted>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {TONE_IDS.map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onToneChange(id)}
                        aria-pressed={tone === id}
                        className={`min-h-11 rounded-lg px-3 text-xs font-medium capitalize transition ${
                          tone === id
                            ? 'bg-violet-600 text-white dark:bg-violet-500'
                            : 'border border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300'
                        }`}
                      >
                        {id}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em]">
                    <Muted>README language</Muted>
                  </span>
                  <select
                    value={language}
                    onChange={(event) => onLanguageChange(event.target.value as Language)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 sm:text-sm dark:border-white/12 dark:bg-black/25 dark:text-slate-100"
                  >
                    {LANGUAGES.map((entry) => (
                      <option key={entry} value={entry}>
                        {entry}
                      </option>
                    ))}
                  </select>
                </label>

                <TextArea
                  value={notes}
                  onChange={(event) => onNotesChange(event.target.value)}
                  placeholder="Extra context or constraints for the AI…"
                  rows={3}
                  aria-label="Extra context for the AI"
                />
              </div>
            </details>

            {/* Metadata-only path: fixes description and topics without spending
                a README generation, which is the flakiest and slowest call. */}
            <Button onClick={onGenerateMetadata} disabled={isBusy || activeRepo.isLoading} className="w-full">
              {busy === 'metadata' ? (
                <>
                  <Spinner className="h-4 w-4" /> Drafting…
                </>
              ) : (
                'Suggest description + topics only'
              )}
            </Button>
          </div>

          <div className="order-1 min-w-0 xl:order-2">
            <ReadmeCompare
              current={activeRepo.readme || activeRepo.codeContext}
              generated={generated?.readmeMd ?? ''}
              isLoading={activeRepo.isLoading}
              pane={pane}
              onPaneChange={onPaneChange}
              onExpand={onExpand}
            />

            {generated?.model ? (
              <p className="mt-1.5 truncate text-xs">
                <Muted>Drafted by {generated.model}</Muted>
              </p>
            ) : null}

            {generated ? (
              <details className="mt-3 rounded-2xl border border-slate-200 dark:border-white/10">
                <summary className="flex min-h-11 cursor-pointer list-none items-center px-4 text-sm font-medium">
                  Refine, copy or download
                </summary>
                <div className="space-y-2 px-4 pb-4">
                  <TextArea
                    value={refinement}
                    onChange={(event) => onRefinementChange(event.target.value)}
                    placeholder="Ask for a change: add a contributing section, make it shorter…"
                    rows={2}
                    aria-label="Refinement instructions"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={onRefine} disabled={isBusy || !refinement.trim()}>
                      {busy === 'refine' ? (
                        <>
                          <Spinner className="h-4 w-4" /> Refining…
                        </>
                      ) : (
                        'Refine'
                      )}
                    </Button>
                    <Button onClick={onCopy}>Copy</Button>
                    <Button onClick={onDownload}>Download</Button>
                  </div>
                </div>
              </details>
            ) : null}

            {debugRaw ? (
              <div className="mt-3 rounded-2xl border border-rose-300 bg-rose-50 p-3 text-sm dark:border-rose-400/30 dark:bg-rose-500/10">
                <div className="mb-1.5 flex items-center justify-between font-semibold">
                  <span>Raw AI response</span>
                  <button type="button" onClick={onDismissDebug} className="text-xs underline">
                    Dismiss
                  </button>
                </div>
                <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-xs opacity-80">
                  {debugRaw}
                </pre>
              </div>
            ) : null}
          </div>
        </div>
      </Card>

      <ActionBar
        hint={
          generated
            ? 'Choose what to write on the next step.'
            : 'Or skip the README and just fix the description and topics.'
        }
      >
        {generated ? (
          <>
            <Button onClick={onGenerate} disabled={isBusy} className="flex-1">
              {busy === 'generate' ? <Spinner className="h-4 w-4" /> : 'Regenerate'}
            </Button>
            <Button variant="primary" onClick={onContinue} className="flex-1">
              Choose changes →
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="primary"
              onClick={onGenerate}
              disabled={isBusy || activeRepo.isLoading}
              className="flex-1"
            >
              {busy === 'generate' ? (
                <>
                  <Spinner className="h-4 w-4" /> Generating…
                </>
              ) : (
                'Generate README'
              )}
            </Button>
            <Button onClick={onContinue} className="shrink-0">
              Skip →
            </Button>
          </>
        )}
      </ActionBar>
    </div>
  )
}

function ApplyStep({
  repo,
  generated,
  selection,
  description,
  topics,
  homepage,
  parsedTopics,
  selectedCount,
  onToggle,
  onDescriptionChange,
  onTopicsChange,
  onHomepageChange,
  onBack,
  onApply,
  writeMode,
  onWriteModeChange,
  queuedAssets,
  onRemoveAsset,
  onDownloadPack,
}: {
  writeMode: WriteMode
  onWriteModeChange: (mode: WriteMode) => void
  queuedAssets: QueuedAsset[]
  onRemoveAsset: (path: string) => void
  onDownloadPack: () => void
  repo: RepoRecord
  generated: AiSuggestions | null
  selection: WriteSelection
  description: string
  topics: string
  homepage: string
  parsedTopics: string[]
  selectedCount: number
  onToggle: (field: keyof WriteSelection) => void
  onDescriptionChange: (value: string) => void
  onTopicsChange: (value: string) => void
  onHomepageChange: (value: string) => void
  onBack: () => void
  onApply: () => void
}) {
  const invalidTopics = parsedTopics.filter((topic) => !/^[a-z0-9][a-z0-9-]*$/.test(topic))

  return (
    <div className="animate-rise flex flex-1 flex-col">
      <Card className="flex-1 p-4 sm:p-5">
        <h2 className="text-base font-semibold">What should GitTidy write?</h2>
        <p className="mt-1 text-sm">
          <Muted>Everything is off by default unless it has a draft ready.</Muted>
        </p>

        <div className="mt-4 space-y-3">
          <WriteRow
            checked={selection.readme}
            onToggle={() => onToggle('readme')}
            disabled={!generated?.readmeMd}
            label="README.md"
            summary={
              generated?.readmeMd
                ? `Replaces the current README with the ${countWords(generated.readmeMd)}-word draft.`
                : 'Generate a README on the previous step to enable this.'
            }
          />

          <WriteRow
            checked={selection.description}
            onToggle={() => onToggle('description')}
            label="Description"
            summary={`Currently: ${repo.description || 'not set'}`}
          >
            <TextField
              value={description}
              onChange={(event) => onDescriptionChange(event.target.value)}
              placeholder="One sentence describing the project"
              maxLength={350}
              aria-label="Repository description"
            />
            <p className="mt-1 text-xs">
              <Muted>
                {description.length}/160 shown on GitHub
                {description.length > 160 ? ' — the rest is truncated in listings' : ''}
              </Muted>
            </p>
          </WriteRow>

          <WriteRow
            checked={selection.topics}
            onToggle={() => onToggle('topics')}
            label="Topics"
            summary={`Currently: ${repo.topics.join(', ') || 'none'}`}
          >
            <TextField
              value={topics}
              onChange={(event) => onTopicsChange(event.target.value)}
              placeholder="react, typescript, github-api"
              aria-label="Repository topics, comma separated"
            />
            {parsedTopics.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {parsedTopics.map((topic) => (
                  <span
                    key={topic}
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      /^[a-z0-9][a-z0-9-]*$/.test(topic)
                        ? 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300'
                        : 'bg-rose-100 text-rose-800 dark:bg-rose-400/15 dark:text-rose-200'
                    }`}
                  >
                    {topic}
                  </span>
                ))}
              </div>
            ) : null}
            {invalidTopics.length > 0 ? (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-300">
                GitHub only accepts lowercase letters, numbers and hyphens. Fix: {invalidTopics.join(', ')}
              </p>
            ) : null}
          </WriteRow>

          <WriteRow
            checked={selection.homepage}
            onToggle={() => onToggle('homepage')}
            label="Homepage / deploy link"
            summary={`Currently: ${repo.homepage || 'not set'}`}
          >
            <TextField
              value={homepage}
              onChange={(event) => onHomepageChange(event.target.value)}
              placeholder="https://your-project.vercel.app"
              type="url"
              inputMode="url"
              aria-label="Homepage URL"
            />
          </WriteRow>

          {/* Rendered whether or not the row is ticked, so someone who has not
              deployed yet still finds out how — it is the most common gap. */}
          {!homepage.trim() ? <DeployHelp /> : null}

          {queuedAssets.map((asset) => (
            <div
              key={asset.path}
              className="flex items-center gap-3 rounded-2xl border border-violet-400 bg-violet-50/60 p-3 dark:border-violet-400/50 dark:bg-violet-400/[0.07]"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{asset.label}</span>
                <span className="block truncate text-xs">
                  <Muted>{asset.path} · pull request only</Muted>
                </span>
              </span>
              <Button onClick={() => onRemoveAsset(asset.path)} aria-label={`Remove ${asset.label}`}>
                Remove
              </Button>
            </div>
          ))}
        </div>

        <fieldset className="mt-5">
          <legend className="text-sm font-semibold">How to write the files</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <WriteModeOption
              checked={writeMode === 'pull-request'}
              onSelect={() => onWriteModeChange('pull-request')}
              label="One pull request"
              summary="All file changes in one commit, for you to merge."
            />
            {queuedAssets.length === 0 && (
              <WriteModeOption
                checked={writeMode === 'direct'}
                onSelect={() => onWriteModeChange('direct')}
                label="Straight to the default branch"
                summary="The README is committed right away."
              />
            )}
          </div>
        </fieldset>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button onClick={onDownloadPack} disabled={selectedCount === 0}>
            Download TidyPack
          </Button>
          <span className="text-xs">
            <Muted>A zip of the old and new versions of everything ticked here.</Muted>
          </span>
        </div>
      </Card>

      <ActionBar
        hint={
          selectedCount === 0
            ? 'Tick at least one item to continue.'
            : `${selectedCount} change${selectedCount === 1 ? '' : 's'} ready to review.`
        }
      >
        <Button onClick={onBack} className="shrink-0">
          ← Back
        </Button>
        <Button
          variant="primary"
          onClick={onApply}
          disabled={selectedCount === 0 || invalidTopics.length > 0}
          className="flex-1"
        >
          Review &amp; apply
        </Button>
      </ActionBar>
    </div>
  )
}

function WriteModeOption({
  checked,
  onSelect,
  label,
  summary,
}: {
  checked: boolean
  onSelect: () => void
  label: string
  summary: string
}) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border p-3 transition ${
        checked
          ? 'border-violet-400 bg-violet-50/60 dark:border-violet-400/50 dark:bg-violet-400/[0.07]'
          : 'border-slate-200 dark:border-white/10'
      }`}
    >
      <input
        type="radio"
        name="write-mode"
        checked={checked}
        onChange={onSelect}
        className="mt-0.5 h-5 w-5 shrink-0 accent-violet-600"
      />
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        <span className="block text-xs">
          <Muted>{summary}</Muted>
        </span>
      </span>
    </label>
  )
}

function WriteRow({
  checked,
  disabled,
  label,
  summary,
  onToggle,
  children,
}: {
  checked: boolean
  disabled?: boolean
  label: string
  summary: string
  onToggle: () => void
  children?: React.ReactNode
}) {
  return (
    <div
      className={`rounded-2xl border p-3 transition ${
        checked
          ? 'border-violet-400 bg-violet-50/60 dark:border-violet-400/50 dark:bg-violet-400/[0.07]'
          : 'border-slate-200 dark:border-white/10'
      } ${disabled ? 'opacity-55' : ''}`}
    >
      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
          className="mt-0.5 h-5 w-5 shrink-0 accent-violet-600"
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{label}</span>
          <span className="block truncate text-xs">
            <Muted>{summary}</Muted>
          </span>
        </span>
      </label>
      {checked && children ? <div className="mt-3">{children}</div> : null}
    </div>
  )
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof GitHubClientError || error instanceof AiClientError) {
    return error.message
  }
  if (error instanceof Error && error.message) return error.message
  return fallback
}
