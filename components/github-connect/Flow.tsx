'use client'

// The GitHub screens where they stand (the setup's route card, or Site settings' Tracking script, R309): back from
// GitHub, the verification in the person's own session (S1), then the repository (screen 3), the preview (screen 4),
// the pull request (screen 5) and the cases that cannot go on (screen 6). One entry per site holds where the screens
// are (store.ts); the rest is the screen's own state, read again from the server after a reload.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useSWRConfig } from 'swr'
import { Switcher } from '@ciphera-net/facet'
import { CopyBlock } from '@/components/ui/CopyBlock'
import { getIntegration } from '@/lib/integrations'
import { FLOORS } from '@/lib/install-patch'
import {
  gitHubFailure,
  openGitHubPullRequest,
  planGitHub,
  readGitHubRequest,
  verifyGitHub,
  type GitHubAccount,
  type GitHubFailure,
  type GitHubPlan,
  type GitHubRepository,
  type GitHubRequestView,
  type GitHubVerifyAnswer,
} from '@/lib/api/github-connect'
import { linkKey, rememberPull } from './link'
import { GREY, GitHubMark, Head, LoadingPane, Outline, PANE, Primary, StatePane, TextButton, Tile, WordsLine } from './parts'
import { PickScreen, type RepoLists } from './PickScreen'
import { PullRequestScreen } from './PullRequestScreen'
import { followGitHub } from './redirect'
import { useStartGitHub } from './start'
import { endFlow, takeReturnValues, writeFlow, type GitHubFlowEntry, type GitHubOutcome, type GitHubPlace } from './store'
import { WORDS, frameworkName } from './words'

export interface FlowSiteRef {
  id: string
  domain: string
}

export interface FlowProps {
  site: FlowSiteRef
  entry: GitHubFlowEntry
  /** "Add the file yourself", "Show the lines to add": the screens step aside for the file. */
  onFile: () => void
  /** "Show the layout steps", "Show the steps for a tag": the screens step aside for the platform's hand steps. */
  onLayout: () => void
  /** The code block's look where the screens stand (the setup draws it on its glass). */
  codeClass?: string
}

/** The screens for the site's entry: the pull request once there is one, a fixed outcome, or the request's steps. */
export function Flow({ site, entry, onFile, onLayout, codeClass }: FlowProps) {
  if (entry.opened) return <PullRequestScreen siteId={site.id} place={entry.place} opened={entry.opened} onFile={onFile} />
  if (entry.outcome) return <OutcomeScreen siteId={site.id} place={entry.place} outcome={entry.outcome} onFile={onFile} />
  if (entry.rid) return <RequestScreen key={entry.rid} site={site} entry={entry} rid={entry.rid} onFile={onFile} onLayout={onLayout} codeClass={codeClass} />
  return null
}

// ------------------------------------------------------------------ outcomes that need no request

function OutcomeScreen({ siteId, place, outcome, onFile }: { siteId: string; place: GitHubPlace; outcome: GitHubOutcome; onFile: () => void }) {
  const { start, starting } = useStartGitHub(siteId, place)
  const again = (words: string) => (
    <Outline onClick={() => void start()} loading={starting}>
      <GitHubMark />
      {words}
    </Outline>
  )
  const self = <TextButton onClick={onFile}>{WORDS.back}</TextButton>
  const fileButton = <Outline onClick={onFile}>{WORDS.back}</Outline>
  switch (outcome) {
    case 'paused':
      return (
        <>
          <Head line={WORDS.pausedHead} onBack={onFile} />
          <StatePane kind="paused" tone="off" title={WORDS.pausedTitle} line={WORDS.pausedLine} actions={fileButton} />
        </>
      )
    case 'no_permission':
      return (
        <>
          <Head line={WORDS.noPermissionHead} onBack={onFile} />
          <StatePane kind="no_permission" tone="off" title={WORDS.noPermissionTitle} line={WORDS.noPermissionLine} actions={fileButton} />
        </>
      )
    case 'limited':
      return (
        <>
          <Head line={WORDS.cancelledHead} onBack={onFile} />
          <StatePane kind="limited" tone="off" title={WORDS.limitedTitle} line={WORDS.limitedLine} actions={fileButton} />
        </>
      )
    case 'unavailable':
      return (
        <>
          <Head line={WORDS.cancelledHead} onBack={onFile} />
          <StatePane kind="unavailable" tone="broken" title={WORDS.unavailableTitle} line={WORDS.unavailableLine} actions={<>{again(WORDS.tryAgain)}{self}</>} />
        </>
      )
    case 'github_failed':
      return (
        <>
          <Head line={WORDS.cancelledHead} onBack={onFile} />
          <StatePane kind="github_failed" tone="broken" title={WORDS.githubTitle} line={WORDS.githubLine} actions={<>{again(WORDS.tryAgain)}{self}</>} />
        </>
      )
    case 'expired':
      return (
        <>
          <Head line={WORDS.expiredHead} onBack={onFile} />
          <StatePane kind="expired" tone="off" title={WORDS.expiredTitle} line={WORDS.expiredLine} actions={<>{again(WORDS.startAgain)}{self}</>} />
        </>
      )
    case 'asked':
      return (
        <>
          <Head line={WORDS.askedHead} onBack={onFile} />
          <StatePane kind="asked" tone="off" title={WORDS.askedTitle} line={WORDS.askedLine} actions={<>{again(WORDS.startAgain)}{self}</>} />
        </>
      )
    case 'cancelled':
      return (
        <>
          <Head line={WORDS.cancelledHead} onBack={onFile} />
          <StatePane kind="cancelled" tone="off" title={WORDS.cancelledTitle} line={WORDS.cancelledLine} actions={<>{again(WORDS.way.button)}{self}</>} />
        </>
      )
    case 'none':
      return (
        <>
          <Head line={WORDS.noneHead} onBack={onFile} />
          <StatePane kind="none" tone="off" title={WORDS.noneTitle} line={WORDS.noneLine} actions={<>{again(WORDS.noneAction)}{self}</>} />
        </>
      )
  }
}

// ------------------------------------------------------------------ the request

interface Picked {
  account: GitHubAccount
  repo: GitHubRepository
}

/** A failure the screen shows in place, with its way on: it ends nothing, and a reload starts from the repositories. */
type LocalFailure =
  | 'no_access'
  | 'github_failed'
  | 'unavailable'
  | 'limited'
  | 'blocked'
  | 'path_taken'
  | 'branch_taken'
  | 'branch_left'
  | 'open_in_progress'
  | 'pull_request_exists'

type Step =
  | { k: 'loading' }
  | { k: 'pick'; view: GitHubRequestView }
  | { k: 'planning'; view: GitHubRequestView; picked: Picked; directory: string }
  | { k: 'plan'; view: GitHubRequestView; picked: Picked; plan: GitHubPlan; changed: boolean; opening: boolean }
  | {
      k: 'failed'
      view: GitHubRequestView | null
      picked: Picked | null
      failure: LocalFailure
      retry: (() => void) | null
      path: string | null
      /** The branch Pulse left (branch_left), drawn as code. */
      branch: string | null
    }

/** The verification sent for a request, shared by every mount of its screen: the code is sent once (S17). */
const verifications = new Map<string, Promise<GitHubVerifyAnswer>>()

function verifyOnce(siteId: string, rid: string): Promise<GitHubVerifyAnswer> | null {
  const running = verifications.get(rid)
  if (running) return running
  const values = takeReturnValues(rid)
  if (!values) return null
  const sent = verifyGitHub(siteId, rid, values)
  verifications.set(rid, sent)
  // Kept while it runs, for a screen mounted again meanwhile; once answered, a new screen reads the request instead.
  const forget = () => {
    verifications.delete(rid)
  }
  sent.then(forget, forget)
  return sent
}

/** How long a screen waits for another call's verification to finish: its claim lives 2 minutes on the server. */
const VERIFYING_POLL_MS = 2_000
const VERIFYING_GIVE_UP_MS = 150_000

function RequestScreen({ site, entry, rid, onFile, onLayout, codeClass }: FlowProps & { rid: string }) {
  const [step, setStep] = useState<Step>({ k: 'loading' })
  const [lists, setLists] = useState<RepoLists>({})
  const alive = useRef(true)
  const { mutate } = useSWRConfig()
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const set = useCallback((s: Step) => {
    if (alive.current) setStep(s)
  }, [])

  /** An outcome that ends the screens' request: kept in the entry, so a reload shows it again. */
  const end = useCallback(
    (outcome: GitHubOutcome) => {
      if (alive.current) writeFlow({ siteId: site.id, place: entry.place, rid: null, from: entry.from, outcome, opened: null })
    },
    [site.id, entry.place, entry.from],
  )

  /** A failure of a step after the verification: said in place, or an outcome when it ends the request. */
  const failed = useCallback(
    (f: GitHubFailure, ctx: { view: GitHubRequestView | null; picked: Picked | null; retry: (() => void) | null; path?: string | null }) => {
      switch (f.kind) {
        case 'expired':
        case 'paused':
        case 'no_permission':
          end(f.kind)
          return
        case 'plan_changed':
          return
        default:
          set({ k: 'failed', view: ctx.view, picked: ctx.picked, failure: f.kind, retry: ctx.retry, path: ctx.path ?? null, branch: f.kind === 'branch_left' ? f.branch : null })
      }
    },
    [end, set],
  )

  /** The request as the server holds it now (5.3): the accounts once it is verified. */
  const read = useCallback(async () => {
    const started = Date.now()
    for (;;) {
      let view: GitHubRequestView
      try {
        view = await readGitHubRequest(site.id, rid)
      } catch (err) {
        failed(gitHubFailure(err), { view: null, picked: null, retry: () => void read() })
        return
      }
      if (!alive.current) return
      switch (view.stage) {
        case 'verified':
          if (view.accounts.length === 0) end('none')
          else set({ k: 'pick', view })
          return
        case 'asked':
          end('asked')
          return
        case 'verifying':
          // Another call holds the verification (a second tab, a reload in the middle): wait for it to finish.
          if (Date.now() - started > VERIFYING_GIVE_UP_MS) {
            end('expired')
            return
          }
          await new Promise((r) => setTimeout(r, VERIFYING_POLL_MS))
          if (!alive.current) return
          continue
        default:
          // Sent or at the install page with nothing to verify here: the person came back another way. Nothing to show.
          endFlow(site.id)
          return
      }
    }
  }, [site.id, rid, failed, end, set])

  // Back from GitHub: the verification, once; after a reload, the request as it stands. Once per screen: a second run
  // of the effect (React's development check) finds the same verification and must not answer it twice.
  const begun = useRef(false)
  useEffect(() => {
    if (begun.current) return
    begun.current = true
    const sent = verifyOnce(site.id, rid)
    if (!sent) {
      void read()
      return
    }
    sent.then(
      (answer) => {
        if (!alive.current) return
        if (answer.kind === 'install') {
          // GitHub's install page, with this request as its state. Followed only when it is GitHub's (S11).
          if (!followGitHub(answer.redirect)) end('unavailable')
          return
        }
        switch (answer.stage) {
          case 'verified':
          case 'verifying':
            void read()
            return
          case 'asked':
          case 'cancelled':
          case 'none':
            end(answer.stage)
            return
          default:
            void read()
        }
      },
      (err) => {
        // The code was tried, so the request is burned (5.2a): every failure here ends it.
        const f = gitHubFailure(err)
        end(f.kind === 'expired' || f.kind === 'paused' || f.kind === 'no_permission' || f.kind === 'limited' || f.kind === 'github_failed' ? f.kind : 'unavailable')
      },
    )
  }, [site.id, rid, read, end])

  const plan = useCallback(
    async (view: GitHubRequestView, picked: Picked, directory = '') => {
      set({ k: 'planning', view, picked, directory })
      let answer: GitHubPlan
      try {
        answer = await planGitHub(site.id, rid, { installation: picked.account.installation, repository: picked.repo.repository, directory })
      } catch (err) {
        failed(gitHubFailure(err), { view, picked, retry: () => void plan(view, picked, directory) })
        return
      }
      if (!alive.current) return
      if (answer.outcome === 'open_already' && answer.number) {
        // Pulse opened a pull request for this site in this repository, and it is still open: that one is the answer.
        // The plan names no branch: the pull request's screen reads it from 5.7.
        rememberPull(site.id, answer.number, { url: answer.url, branch: null })
        writeFlow({ ...entry, rid, outcome: null, opened: { number: answer.number, url: answer.url, path: null, branch: null } })
        return
      }
      set({ k: 'plan', view, picked, plan: answer, changed: false, opening: false })
    },
    [site.id, rid, entry, set, failed],
  )

  const open = useCallback(
    async (view: GitHubRequestView, picked: Picked, p: GitHubPlan) => {
      if (!p.file || !p.base || !p.platform) return
      set({ k: 'plan', view, picked, plan: p, changed: false, opening: true })
      try {
        const link = await openGitHubPullRequest(
          site.id,
          rid,
          { installation: picked.account.installation, repository: picked.repo.repository, directory: p.directory },
          { platform: p.platform, path: p.file.path, baseSha: p.base.sha },
        )
        if (!alive.current || !link.number) return
        // The answer names the branch the call created (`pulse/add-analytics`, or `-2` to `-5` when that was taken).
        rememberPull(site.id, link.number, link)
        void mutate(linkKey(site.id), link, { revalidate: false })
        writeFlow({ ...entry, rid, outcome: null, opened: { number: link.number, url: link.url, path: p.file.path, branch: link.branch } })
      } catch (err) {
        const f = gitHubFailure(err)
        if (f.kind === 'plan_changed') {
          // The repository moved between the preview and the press: the fresh plan, said as such. Nothing was written.
          if (f.plan.outcome === 'open_already' && f.plan.number) {
            writeFlow({ ...entry, rid, outcome: null, opened: { number: f.plan.number, url: f.plan.url, path: null, branch: null } })
            return
          }
          set({ k: 'plan', view, picked, plan: f.plan, changed: true, opening: false })
          return
        }
        failed(f, { view, picked, retry: () => void open(view, picked, p), path: p.file.path })
      }
    },
    [site.id, rid, entry, set, failed, mutate],
  )

  const pickAnother = (view: GitHubRequestView | null) => (view ? set({ k: 'pick', view }) : void read())

  switch (step.k) {
    case 'loading':
      return (
        <>
          <Head onBack={onFile} />
          <LoadingPane />
        </>
      )
    case 'pick':
      return (
        <PickScreen
          siteId={site.id}
          rid={rid}
          domain={site.domain}
          view={step.view}
          lists={lists}
          setLists={setLists}
          onPick={(account, repo) => void plan(step.view, { account, repo })}
          onFile={onFile}
          onEnd={end}
        />
      )
    case 'planning':
      return (
        <>
          <Head line={step.picked.repo.name} onBack={onFile} />
          <LoadingPane rows={2} />
        </>
      )
    case 'plan':
      return (
        <PlanScreen
          domain={site.domain}
          picked={step.picked}
          plan={step.plan}
          changed={step.changed}
          opening={step.opening}
          codeClass={codeClass}
          onOpen={() => void open(step.view, step.picked, step.plan)}
          onFolder={(directory) => void plan(step.view, step.picked, directory)}
          onPickOther={() => pickAnother(step.view)}
          onFile={onFile}
          onLayout={onLayout}
        />
      )
    case 'failed':
      return <FailedScreen step={step} onFile={onFile} onPickOther={() => pickAnother(step.view)} />
  }
}

// ------------------------------------------------------------------ the preview and what a plan can answer

/** The floor of the template a plan answered, in the words the file's line uses ("Next.js 15.3"). */
function floorOf(plan: GitHubPlan): string {
  switch (plan.platform) {
    case 'nextjs':
      return FLOORS.nextjs
    case 'nuxt':
      return FLOORS.nuxt
    case 'svelte':
      return FLOORS.svelte
    case 'gatsby':
      return FLOORS.gatsby
    case 'docusaurus':
      return FLOORS.docusaurus
    case 'remix':
      return plan.file?.text.includes('react-router') ? FLOORS.rr7 : FLOORS.remix2
    default:
      return plan.platform ?? ''
  }
}

/** Pure: whether the file goes into the folder's `src` (Next.js) or `app` (Nuxt), from where the server put it. */
export function folderOf(plan: GitHubPlan): 'src' | 'app' | null {
  if (!plan.file) return null
  const rel = plan.directory ? plan.file.path.slice(plan.directory.length + 1) : plan.file.path
  if (plan.platform === 'nextjs' && rel.startsWith('src/')) return 'src'
  if (plan.platform === 'nuxt' && rel.startsWith('app/')) return 'app'
  return null
}

function PlanScreen({
  domain,
  picked,
  plan,
  changed,
  opening,
  codeClass,
  onOpen,
  onFolder,
  onPickOther,
  onFile,
  onLayout,
}: {
  domain: string
  picked: Picked
  plan: GitHubPlan
  changed: boolean
  opening: boolean
  codeClass?: string
  onOpen: () => void
  onFolder: (directory: string) => void
  onPickOther: () => void
  onFile: () => void
  onLayout: () => void
}) {
  const head = <Head line={picked.repo.name} onBack={onFile} />
  const pickOther = <TextButton onClick={onPickOther}>{WORDS.pickOther}</TextButton>
  const self = <TextButton onClick={onFile}>{WORDS.back}</TextButton>
  const name = plan.platform ? frameworkName(plan.platform, plan.platform === 'remix' ? (plan.file?.text ?? (plan.floor?.startsWith('7') ? 'react-router' : null)) : null) : ''
  switch (plan.outcome) {
    case 'ready': {
      const file = plan.file!
      const pkg = plan.directory ? `${plan.directory}/package.json` : 'package.json'
      const icon = plan.platform ? getIntegration(plan.platform)?.icon : null
      return (
        <>
          {head}
          <div className={`flex items-center justify-between gap-4 px-4 py-3 max-sm:flex-wrap max-sm:gap-y-1.5 ${PANE}`} data-github-found="">
            <span className="flex min-w-0 items-center gap-3.5">
              <Tile>{icon ?? <GitHubMark />}</Tile>
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-medium text-white">{plan.version ? `${name} ${plan.version}` : name}</span>
                <span className="block text-sm text-neutral-400">
                  <WordsLine words={WORDS.found(pkg, folderOf(plan))} />
                  {!plan.version && WORDS.noVersion(floorOf(plan))}
                </span>
              </span>
            </span>
            <TextButton onClick={onPickOther} className="max-sm:basis-full max-sm:pl-[50px] max-sm:text-left">
              {WORDS.pickOther}
            </TextButton>
          </div>
          {plan.directories.length > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3" data-github-folder="">
              <p className="text-sm text-neutral-300">{WORDS.whichFolder(domain)}</p>
              <Switcher
                tone="neutral"
                aria-label={WORDS.whichFolder(domain)}
                className="max-w-full overflow-x-auto"
                options={plan.directories.map((d) => ({
                  value: d,
                  label: (
                    <span className="font-mono text-[13px]" data-code="">
                      {d}
                    </span>
                  ),
                }))}
                value={plan.directory}
                onChange={(d) => {
                  if (d !== plan.directory) onFolder(d)
                }}
              />
            </div>
          )}
          {changed && (
            <p className={GREY} role="status" data-github-changed="">
              {WORDS.changed}
            </p>
          )}
          <p className={GREY} data-github-branch="">
            <WordsLine words={WORDS.branch(plan.base!.branch)} />
          </p>
          <CopyBlock label={file.path} code={file.text} copiedToast="Script copied to clipboard" labelWraps className={codeClass} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            <Primary onClick={onOpen} loading={opening}>
              {WORDS.open}
            </Primary>
            <span className="text-sm text-neutral-400">{WORDS.openNote}</span>
          </div>
        </>
      )
    }
    case 'choose_directory':
      return (
        <>
          {head}
          <StatePane
            kind="choose_directory"
            tone="off"
            title={WORDS.chooseTitle(plan.directories.length)}
            line={WORDS.chooseLine(domain)}
            actions={
              <>
                {plan.directories.map((d) => (
                  <Outline key={d} onClick={() => onFolder(d)}>
                    <span className="font-mono text-[13px]" data-code="">
                      {d}
                    </span>
                  </Outline>
                ))}
                {pickOther}
              </>
            }
          />
        </>
      )
    case 'unsupported':
      return (
        <>
          {head}
          <StatePane kind="unsupported" tone="off" title={WORDS.unsupportedTitle} line={WORDS.unsupportedLine} actions={<><Outline onClick={onLayout}>{WORDS.unsupportedAction}</Outline>{pickOther}</>} />
        </>
      )
    case 'too_old':
      return (
        <>
          {head}
          <StatePane
            kind="too_old"
            tone="off"
            title={WORDS.tooOldTitle(plan.version ? `${name} ${plan.version}` : name)}
            line={WORDS.tooOldLine(`${name} ${plan.floor}`)}
            actions={<><Outline onClick={onLayout}>{WORDS.tooOldAction}</Outline>{pickOther}</>}
          />
        </>
      )
    case 'file_exists':
      return (
        <>
          {head}
          <StatePane kind="file_exists" tone="off" title={WORDS.existsTitle} line={<WordsLine words={WORDS.existsLine(plan.path!)} />} actions={<><Outline onClick={onFile}>{WORDS.existsAction}</Outline>{pickOther}</>} />
        </>
      )
    case 'archived':
      return (
        <>
          {head}
          <StatePane kind="archived" tone="off" title={WORDS.archivedTitle} line={WORDS.archivedLine} actions={<><Outline onClick={onPickOther}>{WORDS.pickOther}</Outline>{self}</>} />
        </>
      )
    case 'empty':
      return (
        <>
          {head}
          <StatePane kind="empty" tone="off" title={WORDS.emptyTitle} line={WORDS.emptyLine} actions={<><Outline onClick={onPickOther}>{WORDS.pickOther}</Outline>{self}</>} />
        </>
      )
    case 'open_already':
      // Written to the entry by the caller; the pull request's own screen follows.
      return null
  }
}

function FailedScreen({ step, onFile, onPickOther }: { step: Extract<Step, { k: 'failed' }>; onFile: () => void; onPickOther: () => void }) {
  const head = <Head line={step.picked?.repo.name ?? WORDS.cancelledHead} onBack={onFile} />
  const self = <TextButton onClick={onFile}>{WORDS.back}</TextButton>
  const again = step.retry ? <Outline onClick={step.retry}>{WORDS.tryAgain}</Outline> : null
  const pane = (() => {
    switch (step.failure) {
      case 'no_access':
        return <StatePane kind="no_access" tone="off" title={WORDS.noAccessTitle} line={WORDS.noAccessLine} actions={<><Outline onClick={onPickOther}>{WORDS.pickOther}</Outline>{self}</>} />
      case 'github_failed':
        return <StatePane kind="github_failed" tone="broken" title={WORDS.githubTitle} line={WORDS.githubLine} actions={<>{again}{self}</>} />
      case 'blocked':
        return <StatePane kind="blocked" tone="broken" title={WORDS.blockedTitle} line={WORDS.blockedLine} actions={<>{again}{self}</>} />
      case 'path_taken':
        // Something stands at the path since the preview: the file-exists case, at the preview's path.
        return (
          <StatePane
            kind="file_exists"
            tone="off"
            title={WORDS.existsTitle}
            line={step.path ? <WordsLine words={WORDS.existsLine(step.path)} /> : undefined}
            actions={<><Outline onClick={onFile}>{WORDS.existsAction}</Outline><TextButton onClick={onPickOther}>{WORDS.pickOther}</TextButton></>}
          />
        )
      case 'branch_taken':
        return <StatePane kind="branch_taken" tone="off" title={WORDS.branchTakenTitle} line={<WordsLine words={WORDS.branchTakenLine()} />} actions={<>{again}{self}</>} />
      case 'branch_left':
        return (
          <StatePane
            kind="branch_left"
            tone="off"
            title={WORDS.branchLeftTitle}
            line={step.branch ? <WordsLine words={WORDS.branchLeftLine(step.branch)} /> : undefined}
            actions={<>{again}{self}</>}
          />
        )
      case 'open_in_progress':
        return <StatePane kind="open_in_progress" tone="off" title={WORDS.busyTitle} line={WORDS.busyLine} actions={<>{again}{self}</>} />
      case 'pull_request_exists':
        return <StatePane kind="pull_request_exists" tone="off" title={WORDS.pullExistsTitle} line={WORDS.pullExistsLine} actions={<>{again}{self}</>} />
      case 'limited':
        return <StatePane kind="limited" tone="off" title={WORDS.limitedTitle} line={WORDS.limitedLine} actions={<Outline onClick={onFile}>{WORDS.back}</Outline>} />
      case 'unavailable':
        return <StatePane kind="unavailable" tone="broken" title={WORDS.unavailableTitle} line={WORDS.unavailableLine} actions={<>{again}{self}</>} />
    }
  })()
  return (
    <>
      {head}
      {pane}
    </>
  )
}
