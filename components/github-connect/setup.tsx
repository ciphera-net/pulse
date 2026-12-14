'use client'

// The GitHub connection on the setup's "I add it myself" (R306, R307): the row of its own above the file block, which
// opens in place into what the person reads before GitHub; and back from GitHub, the screens in the route's own place
// (the board's screens 3 to 6, drawn over the route card's body). A site whose pull request Pulse opened shows it there
// too (screen 5), until the person asks for the file.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@ciphera-net/facet'
import { useCan } from '@/lib/auth/permissions'
import { useFeature } from '@/lib/features'
import { GITHUB_CONNECT_FLAG } from './flag'
import { Flow } from './Flow'
import { useGitHubLink } from './link'
import { BUTTON, Facts, GREY, GitHubMark, PANE, Primary, TextButton, Tile } from './parts'
import { PullRequestScreen, SHOWN_STATES } from './PullRequestScreen'
import { useStartGitHub } from './start'
import { endFlow, useGitHubFlow, writeFlow } from './store'
import { WORDS } from './words'

export interface SetupSite {
  id: string
  domain: string
}

/** The row above the file block, and what it opens into. Nothing without the beta. */
export function GitHubWayIn({ site }: { site: SetupSite }) {
  const beta = useFeature(GITHUB_CONNECT_FLAG)
  if (beta !== true) return null
  return <WayIn site={site} />
}

function WayIn({ site }: { site: SetupSite }) {
  const [open, setOpen] = useState(false)
  const canManage = useCan('integrations.manage')
  const { start, starting } = useStartGitHub(site.id, 'setup')
  const panel = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const opened = useRef(false)
  useEffect(() => {
    // Focus follows the row: into the panel when it opens, back to its button when "Not now" closes it.
    if (open) panel.current?.focus()
    else if (opened.current) button.current?.focus()
    opened.current = open
  }, [open])

  const press = () => {
    // A role without integrations.manage is told so here, as the server would answer (finding 4, drawn).
    if (!canManage) {
      writeFlow({ siteId: site.id, place: 'setup', rid: null, from: 'setup', outcome: 'no_permission', opened: null })
      return
    }
    setOpen(true)
  }

  return (
    <div data-github-way={open ? 'before' : 'row'}>
      {open ? (
        <div ref={panel} tabIndex={-1} role="group" className={`px-4 py-3.5 focus-visible:outline-none ${PANE}`} aria-labelledby={`github-before-${site.id}`}>
          <div className="flex items-center gap-3.5">
            <Tile>
              <GitHubMark />
            </Tile>
            <span className="min-w-0">
              <span id={`github-before-${site.id}`} className="block text-[15px] font-medium text-white">
                {WORDS.before.title}
              </span>
              <span className="block text-sm text-neutral-400">{WORDS.before.line}</span>
            </span>
          </div>
          <div className="mt-3 border-t border-white/[0.08] pt-2">
            <Facts />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3">
            <Primary onClick={() => void start()} loading={starting}>
              <GitHubMark />
              {WORDS.before.continue}
            </Primary>
            <TextButton onClick={() => setOpen(false)}>{WORDS.before.notNow}</TextButton>
          </div>
        </div>
      ) : (
        <div className={`flex items-center justify-between gap-x-4 gap-y-3 px-4 py-3 max-sm:flex-wrap ${PANE}`}>
          <span className="flex min-w-0 items-center gap-3.5">
            <Tile>
              <GitHubMark />
            </Tile>
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-white">{WORDS.way.title}</span>
              <span className="block text-sm text-neutral-400">{WORDS.way.line}</span>
            </span>
          </span>
          <span className="flex shrink-0 flex-wrap items-center gap-2 max-sm:basis-full">
            <Button ref={button} variant="outline" onClick={press} className={BUTTON}>
              <GitHubMark />
              {WORDS.way.button}
            </Button>
          </span>
        </div>
      )}
      <p className={`mt-4 ${GREY}`}>{WORDS.way.or}</p>
    </div>
  )
}

const SEEN = (siteId: string) => `pulse_github_set_aside:${siteId}`

/** The pull request the person set aside on this tab ("Add the file yourself"), by its number. */
function useSetAside(siteId: string): [number | null, (n: number) => void] {
  const [n, setN] = useState<number | null>(() => {
    try {
      const v = Number(sessionStorage.getItem(SEEN(siteId)))
      return Number.isInteger(v) && v > 0 ? v : null
    } catch {
      return null
    }
  })
  return [
    n,
    (next: number) => {
      setN(next)
      try {
        sessionStorage.setItem(SEEN(siteId), String(next))
      } catch {
        // Kept for the page's life only.
      }
    },
  ]
}

/**
 * The route's body (`children`), or the GitHub screens in its place: back from GitHub, after a press that cannot go
 * on, and while the site has a pull request Pulse opened. Nothing changes without the beta.
 */
export function GitHubSetupScreen({ site, onLayout, codeClass, children }: { site: SetupSite; onLayout: () => void; codeClass?: string; children: ReactNode }) {
  const beta = useFeature(GITHUB_CONNECT_FLAG)
  if (beta !== true) return <>{children}</>
  return (
    <SetupScreen site={site} onLayout={onLayout} codeClass={codeClass}>
      {children}
    </SetupScreen>
  )
}

function SetupScreen({ site, onLayout, codeClass, children }: { site: SetupSite; onLayout: () => void; codeClass?: string; children: ReactNode }) {
  const entry = useGitHubFlow(site.id)
  const canManage = useCan('integrations.manage')
  // The site's pull request (5.7) needs integrations.manage, as every route of the connection does.
  const { data: link } = useGitHubLink(site.id, canManage)
  const [setAside, putAside] = useSetAside(site.id)
  const toFile = () => {
    const n = entry?.opened?.number ?? link?.number ?? null
    endFlow(site.id)
    if (n) putAside(n)
  }
  let screen: ReactNode = null
  if (entry?.place === 'setup') {
    screen = (
      <Flow
        site={site}
        entry={entry}
        onFile={toFile}
        onLayout={() => {
          toFile()
          onLayout()
        }}
        codeClass={codeClass}
      />
    )
  } else if (!entry && link?.number && SHOWN_STATES.includes(link.state) && setAside !== link.number) {
    screen = <PullRequestScreen siteId={site.id} place="setup" opened={{ number: link.number, url: link.url, path: null, branch: link.branch }} onFile={toFile} />
  }
  if (!screen) return <>{children}</>
  return (
    <div className="space-y-5" data-github-screen="">
      {screen}
    </div>
  )
}
