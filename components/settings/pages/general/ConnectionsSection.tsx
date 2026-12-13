'use client'

import * as React from 'react'
import { Button } from '@ciphera-net/facet'
import { HoldDialog } from '@ciphera-net/facet-hold'
import { Plugs } from '@phosphor-icons/react'
import { KitDialogTitle, KitRow, KitRows, KitSection, KitStatus } from '@/components/settings/kit/Kit'
import { DESTRUCTIVE_OUTLINE } from '@/components/settings/unified/DangerZone'
import { shortDate } from '@/components/settings/pages/developers/format'
import { LoadErrorRow } from '@/components/settings/pages/developers/parts'
import { useRemoveLater } from '@/components/settings/pages/developers/useRemoveLater'
import { listSiteConnections, revokeSiteConnection, type SiteConnection, type SiteConnectionPlatform } from '@/lib/api/site-connections'
import { usePendingKeys } from '@/lib/hold/pending'
import { useDisplayZone } from '@/lib/hooks/useDisplayZone'
import { getIntegration } from '@/lib/integrations'

/**
 * Settings → General, "Connections" (R216 and R217; the look round's option O2, R225; board
 * Pulse/docs/data/08-12-2026-connection-row-mocks/): the site's live plugin connections, in a section of their own
 * directly under Tracking script. The section exists only while the site has a live connection, so it leaves the page
 * with its last row. Each row is the platform's mark, "WordPress plugin", the status leading the caption ("Connected
 * on 8 Dec · example.com", settings' one date format) and Disconnect, which opens the hold dialog every Disconnect in
 * settings uses. A confirmed Disconnect hides the row at once and is sent when the 6-second Undo runs out. Ending a
 * connection leaves the script on the site's pages, so Pulse goes on counting (R212).
 *
 * Owners and admins only (`integrations.manage`, the permission both routes ask for): for anyone else nothing is asked
 * and nothing is drawn, as the Data page leaves its services out for them.
 *
 * The site's pull request from the GitHub App connection (its beta) joins the section as a row of its own, after the
 * plugins' (the page hands it in, components/sites/github-edition.tsx); with it the section's line is the one the look
 * round drew for a section that holds more than a plugin.
 */

/** How long the page waits for the list once the site is ready: the same wait as for the beta (BETA_WAIT_MS). */
export const CONNECTIONS_WAIT_MS = 1_500

const LINE = "A connected plugin shows in your site's admin whether visits arrive."

/** Each platform's mark and words. A platform the server adds needs its own here before its rows can be drawn. */
const PLATFORM: Record<
  SiteConnectionPlatform,
  { logo: React.ReactNode; label: string; dialogTitle: string; dialogText: (host: string) => string; done: string; failure: string }
> = {
  wordpress: {
    // The mark Pulse's list of platforms draws for WordPress, as the script's platform row does.
    logo: getIntegration('wordpress')?.icon,
    label: 'WordPress plugin',
    dialogTitle: 'Disconnect the WordPress plugin?',
    dialogText: (host) =>
      `Pulse still counts visits to ${host}, because the plugin keeps the script on your pages. The plugin stops showing whether visits arrive until you connect it again from WordPress. After 6 seconds this can't be undone.`,
    done: 'WordPress plugin disconnected',
    failure: "Couldn't disconnect the WordPress plugin. Try again.",
  },
}

const pendingKey = (connectionId: string) => `site-connection:${connectionId}`

/** The list as the section draws it. `off`: the person may not read it, so nothing is asked. */
export type ConnectionList =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; connections: SiteConnection[] }

type Answer = Extract<ConnectionList, { status: 'failed' | 'ready' }>

export interface SiteConnectionsRead {
  list: ConnectionList
  /** Reads the list again. The last answer stays until the new one comes. */
  reload: () => Promise<void>
}

/**
 * The site's live connections, read when the page opens, on Try again and after a disconnect. A failure is said,
 * never drawn as an empty list, which would read as "nothing is connected". Only the newest read's answer is kept, and
 * an answer is kept with its site, so no other site's list ever shows as this one's.
 */
export function useSiteConnections(siteId: string, enabled: boolean): SiteConnectionsRead {
  const [answer, setAnswer] = React.useState<{ siteId: string; list: Answer } | null>(null)
  const asked = React.useRef(0)

  const reload = React.useCallback(async () => {
    const ask = ++asked.current
    let list: Answer
    try {
      list = { status: 'ready', connections: await listSiteConnections(siteId) }
    } catch {
      list = { status: 'failed' }
    }
    if (ask === asked.current) setAnswer({ siteId, list })
  }, [siteId])

  React.useEffect(() => {
    if (enabled) void reload()
  }, [enabled, reload])

  const list: ConnectionList = !enabled ? { status: 'off' } : answer?.siteId === siteId ? answer.list : { status: 'loading' }
  return { list, reload }
}

/**
 * Whether the page may draw: the list's first answer came (or nothing is asked), or CONNECTIONS_WAIT_MS passed once the
 * site was ready. The page waits for it as it waits for the beta, so the section never comes under a page already
 * drawn; a list slower than that no longer holds the page, and its section then comes when the answer does. Held once
 * true, so the page never goes back to its loading state while it is open.
 */
export function useConnectionsSettled(list: ConnectionList, ready: boolean): boolean {
  const answered = list.status !== 'loading'
  const [settled, setSettled] = React.useState(answered)
  // Set while rendering (React's pattern for state that follows a value), so no frame comes between answer and hold.
  if (!settled && answered) setSettled(true)
  React.useEffect(() => {
    if (settled || !ready) return
    const wait = window.setTimeout(() => setSettled(true), CONNECTIONS_WAIT_MS)
    return () => window.clearTimeout(wait)
  }, [settled, ready])
  return settled
}

export function ConnectionsSection({
  siteId,
  timezone,
  read,
  github,
}: {
  siteId: string
  /** The site's timezone, for a person who shows times in the site's timezone. */
  timezone?: string | null
  read: SiteConnectionsRead
  /** The site's GitHub row and the section's line while it is there; none without the GitHub App connection's beta. */
  github?: { row: React.ReactNode; line: string | null }
}) {
  const { list, reload } = read
  const { zone } = useDisplayZone(timezone)
  const removeLater = useRemoveLater()
  // A connection whose disconnect waits behind the Undo bar is hidden now (PUL-28).
  const pending = usePendingKeys()
  const [retrying, setRetrying] = React.useState(false)
  // The dialog's connection outlives its closing, so its words do not change while it animates out.
  const [target, setTarget] = React.useState<SiteConnection | null>(null)
  const [dialogOpen, setDialogOpen] = React.useState(false)

  const retry = async () => {
    setRetrying(true)
    await reload()
    setRetrying(false)
  }

  const disconnect = () => {
    if (!target) return
    const { id, platform } = target
    removeLater({
      key: pendingKey(id),
      message: PLATFORM[platform].done,
      // `already_ended` (the plugin ended it in the meantime) leaves the site as asked, so it is no failure: either way
      // the list is read again before the row may show.
      send: ({ keepalive }) => revokeSiteConnection(siteId, id, { keepalive }),
      refresh: reload,
      failure: PLATFORM[platform].failure,
    })
  }

  const shown = list.status === 'ready' ? list.connections.filter((c) => !pending.has(pendingKey(c.id))) : []
  const dialogWords = PLATFORM[target?.platform ?? 'wordpress']

  return (
    <>
      {(list.status === 'failed' || shown.length > 0 || github?.row) && (
        <KitSection title="Connections" description={github?.row ? (github.line ?? LINE) : LINE} icon={<Plugs />}>
          <KitRows>
            {list.status === 'failed' ? (
              <LoadErrorRow title="Couldn't load this site's connections." onRetry={() => void retry()} retrying={retrying} />
            ) : (
              shown.map((c) => {
                const words = PLATFORM[c.platform]
                const date = shortDate(c.created_at, zone)
                return (
                  <KitRow
                    key={c.id}
                    icon={words.logo}
                    logo={!!words.logo}
                    label={words.label}
                    caption={
                      <>
                        <KitStatus tone="live">Connected</KitStatus>
                        {` on ${date} · ${c.host}`}
                      </>
                    }
                    control={
                      <Button
                        variant="outline"
                        size="sm"
                        className={DESTRUCTIVE_OUTLINE}
                        onClick={() => {
                          setTarget(c)
                          setDialogOpen(true)
                        }}
                        aria-label={`Disconnect the ${words.label} connected on ${date}`}
                        aria-haspopup="dialog"
                      >
                        Disconnect
                      </Button>
                    }
                  />
                )
              })
            )}
            {github?.row}
          </KitRows>
        </KitSection>
      )}

      {/* Mounted whether or not the section is drawn, so the dialog closes as it should when its row was the last. */}
      <HoldDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={<KitDialogTitle icon={<Plugs weight="bold" />}>{dialogWords.dialogTitle}</KitDialogTitle>}
        description={target ? dialogWords.dialogText(target.host) : undefined}
        holdLabel="Hold to disconnect"
        icon={<Plugs weight="bold" className="h-4 w-4" aria-hidden="true" />}
        onConfirm={disconnect}
        className="max-w-[480px]"
      />
    </>
  )
}
