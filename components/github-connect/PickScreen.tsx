'use client'

// Screen 3: back from GitHub, the repository. Accounts on a switcher when there are several, then the account's
// repositories as the dashboard's list rows, seven a page with the blocks' pager, a search over the names when the
// list is long. Only repositories the person can push to are listed (5.4, S2); the ones they can read and not push to
// are counted under the list ("ask someone with write access", R260). No account avatar anywhere (S20).
//
// The server reads GitHub's pages of 100 one at a time (5.4's `page`, 1 to 20); the screen asks for them in turn while
// the person reads the first, and searches and pages what has come. The accounts' lists are kept by the request's
// screen, so "Pick another repository" comes back to the list as it was.
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { InputGroup, InputGroupAddon, InputGroupInput, Switcher } from '@ciphera-net/facet'
import { MagnifyingGlass } from '@phosphor-icons/react'
import { CardPager, useCardPage } from '@/components/dashboard/CardPager'
import {
  gitHubFailure,
  listGitHubRepositories,
  type GitHubAccount,
  type GitHubFailure,
  type GitHubRepository,
  type GitHubRequestView,
} from '@/lib/api/github-connect'
import { GREY, Head, LoadingPane, OutLink, Outline, PANE, SkeletonRows, StatePane, TextButton } from './parts'
import { WORDS } from './words'

/** What has come of one account's repositories. */
export interface RepoList {
  rows: GitHubRepository[]
  /** The last of the server's pages read (0 before the first). */
  page: number
  more: boolean
  withoutPush: number
  cut: boolean
  /** The last page asked for failed: no page is asked for until the person asks again. */
  failure: GitHubFailure | null
}

/** Each account's list, by its handle. */
export type RepoLists = Record<string, RepoList>

/** Rows a page of the list (the board's seven). */
export const ROWS_A_PAGE = 7
/** The last page of an account's repositories the server reads (5.4: page 1 to 20). */
const LAST_PAGE = 20

const EMPTY: RepoList = { rows: [], page: 0, more: true, withoutPush: 0, cut: false, failure: null }

const ROW =
  'interactive-row w-[calc(100%+1rem)] text-left relative overflow-hidden flex items-center justify-between h-9 group rounded-none px-2 -mx-2'
const BADGE = 'shrink-0 border border-white/[0.1] px-1.5 py-0.5 text-xs text-neutral-400'

export function PickScreen({
  siteId,
  rid,
  domain,
  view,
  lists,
  setLists,
  onPick,
  onFile,
  onEnd,
}: {
  siteId: string
  rid: string
  domain: string
  view: GitHubRequestView
  lists: RepoLists
  setLists: Dispatch<SetStateAction<RepoLists>>
  onPick: (account: GitHubAccount, repo: GitHubRepository) => void
  onFile: () => void
  /** A refusal that ends the request (it ran out, the switch is engaged, the role changed): its outcome. */
  onEnd: (outcome: 'expired' | 'paused' | 'no_permission') => void
}) {
  const [accountIdx, setAccountIdx] = useState(0)
  const [query, setQuery] = useState('')
  const account = view.accounts[Math.min(accountIdx, view.accounts.length - 1)]
  const list = lists[account.installation] ?? EMPTY

  // The account's next page, while there is one: one request at a time, each after the last has answered. The page in
  // flight is remembered outside the list, so the request's own change of state never asks for the same page twice.
  const inFlight = useRef<string | null>(null)
  // The caller's handler for a request that ended, read when it is needed: a new handler is no reason to ask again.
  const ended = useRef(onEnd)
  useEffect(() => {
    ended.current = onEnd
  }, [onEnd])
  const nextPage = !list.failure && list.more && list.page < LAST_PAGE ? list.page + 1 : null
  useEffect(() => {
    if (nextPage === null) return
    const installation = account.installation
    const key = `${installation}:${nextPage}`
    if (inFlight.current === key) return
    inFlight.current = key
    let alive = true
    listGitHubRepositories(siteId, rid, installation, nextPage).then(
      (answer) => {
        if (inFlight.current === key) inFlight.current = null
        if (!alive) return
        setLists((all) => {
          const was = all[installation] ?? EMPTY
          if (was.page >= nextPage) return all
          return {
            ...all,
            [installation]: {
              rows: [...was.rows, ...answer.repositories],
              page: nextPage,
              more: answer.more,
              withoutPush: was.withoutPush + answer.withoutPush,
              cut: was.cut || answer.cut,
              failure: null,
            },
          }
        })
      },
      (err) => {
        if (inFlight.current === key) inFlight.current = null
        if (!alive) return
        const failure = gitHubFailure(err)
        if (failure.kind === 'expired' || failure.kind === 'paused' || failure.kind === 'no_permission') {
          ended.current(failure.kind)
          return
        }
        setLists((all) => ({ ...all, [installation]: { ...(all[installation] ?? EMPTY), failure } }))
      },
    )
    return () => {
      // A page cut short by leaving or by another account is asked again when its list is shown again.
      alive = false
      if (inFlight.current === key) inFlight.current = null
    }
  }, [nextPage, account.installation, siteId, rid, setLists])

  const needle = query.trim().toLowerCase()
  const shown = useMemo(() => (needle ? list.rows.filter((r) => r.name.toLowerCase().includes(needle)) : list.rows), [list.rows, needle])
  const pageCount = Math.max(1, Math.ceil(shown.length / ROWS_A_PAGE))
  const [page, setPage] = useCardPage(`${account.installation}|${needle}`, pageCount)
  const rows = shown.slice((page - 1) * ROWS_A_PAGE, page * ROWS_A_PAGE)
  const finished = !list.more || list.page >= LAST_PAGE
  const several = view.accounts.length > 1
  const long = list.rows.length > ROWS_A_PAGE || (list.more && list.page > 0)

  const switcher = several && (
    <Switcher
      tone="neutral"
      aria-label={WORDS.accounts}
      className="max-w-full overflow-x-auto"
      options={view.accounts.map((a, i) => ({ value: String(i), label: a.login }))}
      value={String(Math.min(accountIdx, view.accounts.length - 1))}
      onChange={(v) => {
        setAccountIdx(Number(v))
        setQuery('')
      }}
    />
  )
  // GitHub's install page of the App the server answered (5.3's `app_url`), where the person changes which repositories
  // it reaches. No App address in the answer: no link.
  const reach = view.appUrl ? (
    <OutLink href={`${view.appUrl}/installations/new`} className="w-fit">
      {WORDS.reach}
    </OutLink>
  ) : null

  // Nothing at all yet: the list's place, held.
  if (list.rows.length === 0 && !finished && !list.failure) {
    return (
      <>
        <Head line={WORDS.pick(domain)} onBack={onFile} />
        {switcher && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">{switcher}</div>}
        <LoadingPane />
      </>
    )
  }

  const retry = () => setLists((all) => ({ ...all, [account.installation]: { ...(all[account.installation] ?? EMPTY), failure: null } }))

  // The first page failed: said in place, with the way to ask again.
  if (list.rows.length === 0 && list.failure) {
    const self = <TextButton onClick={onFile}>{WORDS.back}</TextButton>
    return (
      <>
        <Head line={WORDS.pick(domain)} onBack={onFile} />
        {switcher && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">{switcher}</div>}
        {list.failure.kind === 'github_failed' ? (
          <StatePane kind="github_failed" tone="broken" title={WORDS.githubTitle} line={WORDS.githubLine} actions={<><Outline onClick={retry}>{WORDS.tryAgain}</Outline>{self}</>} />
        ) : list.failure.kind === 'limited' ? (
          <StatePane kind="limited" tone="off" title={WORDS.limitedTitle} line={WORDS.limitedLine} actions={<Outline onClick={onFile}>{WORDS.back}</Outline>} />
        ) : (
          <StatePane kind="unavailable" tone="broken" title={WORDS.unavailableTitle} line={WORDS.unavailableLine} actions={<><Outline onClick={retry}>{WORDS.tryAgain}</Outline>{self}</>} />
        )}
      </>
    )
  }

  // Every page read, and not one repository the person can push to.
  if (list.rows.length === 0 && finished) {
    return (
      <>
        <Head line={list.withoutPush > 0 ? WORDS.readOnlyHead(list.withoutPush, account.login) : WORDS.emptyHead(account.login)} onBack={onFile} />
        {switcher && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">{switcher}</div>}
        {list.withoutPush > 0 && (
          <StatePane
            kind="read_only"
            tone="off"
            title={WORDS.readOnlyTitle(list.withoutPush)}
            line={WORDS.readOnlyLine}
            actions={<Outline onClick={onFile}>{WORDS.back}</Outline>}
          />
        )}
        {reach}
      </>
    )
  }

  return (
    <>
      <Head line={WORDS.pick(domain)} onBack={onFile} />
      {(switcher || long) && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3" data-github-list-head="">
          {switcher || <span />}
          {long && (
            <InputGroup className="h-10 w-full sm:w-72">
              <InputGroupAddon>
                <MagnifyingGlass aria-hidden="true" />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={WORDS.search}
                aria-label={WORDS.search}
                autoComplete="off"
                spellCheck={false}
              />
            </InputGroup>
          )}
        </div>
      )}
      <div className={`px-4 py-3 ${PANE}`} data-github-list="">
        {rows.length > 0 ? (
          <div className="space-y-2">
            {rows.map((r) => (
              <button
                key={r.repository}
                type="button"
                title={r.name}
                className={`${ROW} ${r.archived ? 'cursor-default' : 'cursor-pointer'}`}
                aria-disabled={r.archived || undefined}
                onClick={() => {
                  if (!r.archived) onPick(account, r)
                }}
                data-github-repo=""
              >
                <span className={`min-w-0 truncate text-sm ${r.archived ? 'text-neutral-500' : 'text-white'}`}>{r.name}</span>
                <span className="ml-4 flex shrink-0 items-center gap-2">
                  {r.private && <span className={BADGE}>{WORDS.private}</span>}
                  {r.archived && <span className={BADGE}>{WORDS.archived}</span>}
                </span>
              </button>
            ))}
          </div>
        ) : finished ? (
          // DRAFT: a search that matches no name.
          <p className={GREY}>{`No repository here has "${query.trim()}" in its name.`}</p>
        ) : (
          <SkeletonRows rows={1} />
        )}
        {(list.cut || pageCount > 1 || list.failure) && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-white/[0.08] pt-3">
            {list.cut && <p className="text-xs text-neutral-500" data-github-cut="">{WORDS.cut}</p>}
            {/* A later page that failed: the rows that came stay, and the rest is asked for again on the person's word. */}
            {list.failure && <TextButton onClick={retry}>{WORDS.tryAgain}</TextButton>}
            <CardPager page={page} pageCount={pageCount} onPageChange={setPage} label="repositories" className="ml-auto flex shrink-0 items-center justify-center gap-0.5" />
          </div>
        )}
      </div>
      {list.withoutPush > 0 && (
        <p className={GREY} data-github-read-only="">
          {WORDS.readOnly(list.withoutPush)}
        </p>
      )}
      {reach}
    </>
  )
}
