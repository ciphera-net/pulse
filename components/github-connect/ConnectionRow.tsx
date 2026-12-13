'use client'

// Site settings, Connections: the GitHub row (screen 7b to 7f; the WordPress plugin's row device, R225). The state
// first, a dot and a word, then the pull request and its repository, "View on GitHub" and "Disconnect". After a
// disconnect the row stays, grey, until the page is left, and says where to remove the App on GitHub and that Pulse
// does not remove it (S5, S14; the board's finding 2, as drawn).
import { useState, type ReactNode } from 'react'
import { Button } from '@ciphera-net/facet'
import { HoldDialog } from '@ciphera-net/facet-hold'
import { Plugs } from '@phosphor-icons/react'
import { KitDialogTitle, KitRow, KitStatus } from '@/components/settings/kit/Kit'
import { DESTRUCTIVE_OUTLINE } from '@/components/settings/unified/DangerZone'
import { LoadErrorRow } from '@/components/settings/pages/developers/parts'
import { useRemoveLater } from '@/components/settings/pages/developers/useRemoveLater'
import { usePendingKeys } from '@/lib/hold/pending'
import { disconnectGitHub, type GitHubLink } from '@/lib/api/github-connect'
import { repositoryOf, useGitHubLink, useSetGitHubLink } from './link'
import { GitHubMark } from './parts'
import { APP_PAGE, WORDS } from './words'

const pendingKey = (siteId: string) => `github-link:${siteId}`

export interface GitHubConnectionRow {
  /** The row, or null when the site has no link to show. */
  row: ReactNode
  /** The read has answered (or nothing is asked): the page may draw. */
  settled: boolean
  /** The section's line while the row is in it (the board's, for a section that holds GitHub). */
  line: string | null
}

/**
 * The site's GitHub row for Connections. `enabled` (the beta and integrations.manage) false: nothing is asked and
 * nothing is drawn. A disconnect made on this page is remembered while the page stays open.
 */
export function useGitHubConnectionRow(siteId: string, enabled: boolean): GitHubConnectionRow {
  const { data: link, error, mutate, isValidating } = useGitHubLink(siteId, enabled)
  const [after, setAfter] = useState<{ siteId: string; manageUrl: string } | null>(null)
  const waiting = usePendingKeys().has(pendingKey(siteId))
  const settled = !enabled || link !== undefined || error !== undefined
  if (!enabled) return { row: null, settled, line: null }
  let row: ReactNode = null
  const gone = after?.siteId === siteId ? after.manageUrl : waiting ? APP_PAGE : null
  if (gone) {
    row = <DisconnectedRow manageUrl={gone} />
  } else if (error && !link) {
    row = <LoadErrorRow title={WORDS.connections.loadFailed} onRetry={() => void mutate()} retrying={isValidating} />
  } else if (link && link.state !== 'none' && link.number) {
    row = <LinkRow siteId={siteId} link={link} onDisconnected={(manageUrl) => setAfter({ siteId, manageUrl })} />
  }
  return { row, settled, line: row ? WORDS.connections.line : null }
}

function DisconnectedRow({ manageUrl }: { manageUrl: string }) {
  return (
    <KitRow
      icon={<GitHubMark />}
      logo
      label={WORDS.connections.label}
      caption={
        <>
          <KitStatus tone="off">{WORDS.connections.disconnected}</KitStatus>
          {` · ${WORDS.connections.after}`}
        </>
      }
      control={
        <Button asChild variant="outline" size="sm">
          <a href={manageUrl} target="_blank" rel="noreferrer" data-github-manage="">
            {manageUrl.replace(/^https:\/\//, '')}
          </a>
        </Button>
      }
    />
  )
}

function LinkRow({ siteId, link, onDisconnected }: { siteId: string; link: GitHubLink; onDisconnected: (manageUrl: string) => void }) {
  const removeLater = useRemoveLater()
  const setLink = useSetGitHubLink()
  const [dialogOpen, setDialogOpen] = useState(false)
  const n = link.number as number
  const repo = repositoryOf(link.url)
  const c = WORDS.connections
  const tone = link.state === 'open' ? 'live' : link.state === 'gone' || link.state === 'repository_gone' ? 'broken' : 'off'
  const word =
    link.state === 'open' ? c.open : link.state === 'merged' ? c.merged : link.state === 'closed' ? c.closed : c.gone
  const rest =
    link.state === 'gone' || link.state === 'repository_gone'
      ? c.goneLine
      : link.state === 'merged'
        ? `${c.in(n, repo)} · ${c.mergedTail}`
        : c.in(n, repo)

  const disconnect = () => {
    // The fixed address of the App's page, as the server answers it (5.8); the production App's until it has.
    let manageUrl: string = APP_PAGE
    removeLater({
      key: pendingKey(siteId),
      message: c.done,
      send: async ({ keepalive }) => {
        const answer = await disconnectGitHub(siteId, { keepalive })
        if (answer.manageUrl) manageUrl = answer.manageUrl
      },
      refresh: () => {
        onDisconnected(manageUrl)
        setLink(siteId, { state: 'none', number: null, url: null, checkedAt: null })
      },
      failure: c.failure,
    })
  }

  return (
    <>
      <KitRow
        icon={<GitHubMark />}
        logo
        label={c.label}
        caption={
          <>
            <KitStatus tone={tone}>{word}</KitStatus>
            {` · ${rest}`}
          </>
        }
        control={
          <>
            {link.url && link.state !== 'gone' && link.state !== 'repository_gone' && (
              <Button asChild variant="outline" size="sm">
                <a href={link.url} target="_blank" rel="noreferrer" data-github-view="">
                  {c.view}
                </a>
              </Button>
            )}
            <Button variant="outline" size="sm" className={DESTRUCTIVE_OUTLINE} onClick={() => setDialogOpen(true)} aria-label={c.disconnectName} aria-haspopup="dialog">
              {c.disconnect}
            </Button>
          </>
        }
      />
      <HoldDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={<KitDialogTitle icon={<Plugs weight="bold" />}>{c.dialogTitle}</KitDialogTitle>}
        description={c.dialogText}
        holdLabel={c.holdLabel}
        icon={<Plugs weight="bold" className="h-4 w-4" aria-hidden="true" />}
        onConfirm={disconnect}
        className="max-w-[480px]"
      />
    </>
  )
}
