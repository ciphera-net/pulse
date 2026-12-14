'use client'

// Screen 5: the pull request, open, merged or closed (and out of reach, which the board drew in Settings only),
// beside the setup's own watch for the first visit. Its state is read from GitHub through Pulse while the screen is
// open (5.7, every minute while it is open); a merge is followed by the sentence that the App can now be removed (S5),
// and a link to the App's page the server answered (5.7's `app_url`; none when it answers none).
import { CheckCircle } from '@phosphor-icons/react'
import type { GitHubLinkState } from '@/lib/api/github-connect'
import { pullAddress, pullBranch, repositoryOf, useGitHubLink } from './link'
import { GREY, GitHubMark, Head, Outline, OutLink, StatePane, Step, TextButton, WordsLine } from './parts'
import { useStartGitHub } from './start'
import type { GitHubOpened, GitHubPlace } from './store'
import { WORDS } from './words'

export function PullRequestScreen({
  siteId,
  place,
  opened,
  onFile,
}: {
  siteId: string
  place: GitHubPlace
  /** The pull request as the screen last knew it: from the open, or from the site's link. */
  opened: GitHubOpened
  /** "Add the file yourself": the screens step aside for the file. */
  onFile: () => void
}) {
  const { data: link } = useGitHubLink(siteId, true)
  const { start, starting } = useStartGitHub(siteId, place)
  const n = opened.number
  const same = link && link.number === n
  // Until the site's link says otherwise, a pull request Pulse just opened is open.
  const state: GitHubLinkState = same && link.state !== 'none' ? link.state : 'open'
  const url = (same ? link.url : null) ?? opened.url ?? pullAddress(siteId, n)
  // The branch the server named: 5.7's, read from GitHub, or the open's (5.6). Never a name of the screen's own.
  const branch = (same ? link.branch : null) ?? opened.branch ?? pullBranch(siteId, n)
  const appUrl = link?.appUrl ?? null
  const repo = repositoryOf(url)
  const view = (words: string) =>
    url ? (
      <OutLink href={url} strong>
        {words}
      </OutLink>
    ) : null

  return (
    <>
      <Head line={repo ?? undefined} onBack={onFile} />
      {state === 'open' && (
        <>
          <StatePane
            kind="pr-open"
            tone="live"
            title={WORDS.prOpenTitle(n)}
            line={opened.path && branch ? <WordsLine words={WORDS.prOpenLine(opened.path, branch)} /> : undefined}
            actions={view(WORDS.prView)}
          />
          <ol className="space-y-5" data-github-steps="">
            {WORDS.steps.map((s, i) => (
              <Step key={s} n={i + 1}>
                {s}
              </Step>
            ))}
          </ol>
        </>
      )}
      {state === 'merged' && (
        <>
          <StatePane kind="pr-merged" tone="live" mark={<CheckCircle weight="fill" />} title={WORDS.prMergedTitle(n)} line={WORDS.prMergedLine} actions={view(WORDS.prView)} />
          <div data-github-remove="">
            <p className={GREY}>{WORDS.remove}</p>
            {appUrl && (
              <OutLink href={appUrl} className="mt-2">
                {WORDS.removeLink}
              </OutLink>
            )}
          </div>
        </>
      )}
      {state === 'closed' && (
        <StatePane
          kind="pr-closed"
          tone="off"
          title={WORDS.prClosedTitle(n)}
          line={WORDS.prClosedLine}
          actions={
            <>
              <Outline onClick={() => void start()} loading={starting}>
                <GitHubMark />
                {WORDS.openAnother}
              </Outline>
              <TextButton onClick={onFile}>{WORDS.back}</TextButton>
              {view(WORDS.viewIt)}
            </>
          }
        />
      )}
      {(state === 'gone' || state === 'repository_gone') && (
        <StatePane
          kind="pr-gone"
          tone="broken"
          title={WORDS.prGoneTitle(n)}
          line={WORDS.prGoneLine}
          actions={
            <>
              <Outline onClick={() => void start()} loading={starting}>
                <GitHubMark />
                {WORDS.openAnother}
              </Outline>
              <TextButton onClick={onFile}>{WORDS.back}</TextButton>
            </>
          }
        />
      )}
    </>
  )
}

/** The link states the setup shows as screen 5 when the site has a pull request and no screen of its own is open. */
export const SHOWN_STATES: readonly GitHubLinkState[] = ['open', 'merged', 'closed']
