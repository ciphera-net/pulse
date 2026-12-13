'use client'

// The GitHub connection in Site settings, Tracking script (screen 7a; R309): the way in as a settings row above the
// file, which opens in place into what the person reads before GitHub; and a pull request started here comes back
// here, with the repository, the preview and the pull request's state in the row's place (the same screens as the
// setup's, in the settings page's frame). The beta is the page's to read and hold (GeneralPage), as it holds the
// setup flow's: these parts draw nothing unless they are asked to.
import { useEffect, useRef, useState } from 'react'
import { Button } from '@ciphera-net/facet'
import { KitBlock, KitRow } from '@/components/settings/kit/Kit'
import { useCan } from '@/lib/auth/permissions'
import { useSettledFeature } from '@/lib/features'
import { GITHUB_CONNECT_FLAG } from './flag'
import { Flow } from './Flow'
import { Facts, GitHubMark } from './parts'
import { useStartGitHub } from './start'
import { endFlow, useGitHubFlow, writeFlow } from './store'
import { WORDS } from './words'

/** The beta for Site settings, held through a team switch as the page's other betas are (lib/features). */
export const useGitHubSettingsBeta = (): boolean | null => useSettledFeature(GITHUB_CONNECT_FLAG)

/** Whether the GitHub screens stand in Tracking script for this site now (a request that came back here). */
export function useGitHubSettingsFlow(siteId: string, enabled: boolean): boolean {
  const entry = useGitHubFlow(siteId)
  return enabled && entry?.place === 'settings'
}

const LINK = 'text-xs font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** "Pull request on GitHub", above the file. */
export function GitHubSettingsWayIn({ siteId }: { siteId: string; domain: string }) {
  const [open, setOpen] = useState(false)
  const canManage = useCan('integrations.manage')
  const { start, starting } = useStartGitHub(siteId, 'settings')
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (open) panel.current?.focus()
  }, [open])
  const press = () => {
    if (!canManage) {
      writeFlow({ siteId, place: 'settings', rid: null, from: 'settings', outcome: 'no_permission', opened: null })
      return
    }
    setOpen(true)
  }
  return (
    <>
      <KitRow
        icon={<GitHubMark />}
        logo
        label={WORDS.settingsWay.title}
        caption={WORDS.settingsWay.line}
        control={
          open ? undefined : (
            <Button variant="outline" size="sm" onClick={press} data-github-way="row">
              {WORDS.settingsWay.button}
            </Button>
          )
        }
      />
      {open && (
        <KitBlock>
          <div ref={panel} tabIndex={-1} role="group" className="space-y-3 focus-visible:outline-none" data-github-way="before" aria-label={WORDS.before.title}>
            <Facts />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <Button size="sm" onClick={() => void start()} isLoading={starting}>
                <GitHubMark />
                {WORDS.before.continue}
              </Button>
              <button type="button" onClick={() => setOpen(false)} className={LINK}>
                {WORDS.before.notNow}
              </button>
            </div>
          </div>
        </KitBlock>
      )}
    </>
  )
}

/** The screens in the row's place, while a request stands here. "Add the file yourself" brings the file back. */
export function GitHubSettingsFlow({ siteId, domain, onFile, onLayout }: { siteId: string; domain: string; onFile: () => void; onLayout: () => void }) {
  const entry = useGitHubFlow(siteId)
  const block = useRef<HTMLDivElement>(null)
  const shown = entry?.place === 'settings'
  useEffect(() => {
    // Back from GitHub the screens may stand below the fold: they come into view once, when they first show.
    if (shown) block.current?.scrollIntoView?.({ block: 'nearest' })
  }, [shown])
  if (!entry || !shown) return null
  return (
    <div ref={block} className="space-y-5" data-github-screen="">
      <Flow
        site={{ id: siteId, domain }}
        entry={entry}
        onFile={() => {
          endFlow(siteId)
          onFile()
        }}
        onLayout={() => {
          endFlow(siteId)
          onLayout()
        }}
      />
    </div>
  )
}
