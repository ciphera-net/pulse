'use client'

// The three routes of the setup flow (picks R40 to R43) and what the screen says about the check: the lab's parts
// (Pulse/docs/data/02-12-2026-onboarding-flow-lab/lab/parts.tsx) with the site's own values. Words the lab did not
// draw (a link switched off, a link that could not be made, a person who may not edit the site) are marked where they
// stand: they go to the copy round with the rest.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button, MailIcon, toast } from '@ciphera-net/facet'
import { ArrowSquareOut, ArrowUpRight, CheckCircle, Code, Copy, Globe, Laptop, PaperPlaneTilt, Sparkle } from '@phosphor-icons/react'
import { CopyBlock } from '@/components/ui/CopyBlock'
import { INSTALL_PANEL_WORDS, PlatformPicker, type PlatformPickerWords } from '@/components/sites/PlatformPicker'
import type { Integration } from '@/lib/integrations'
import { CheckLineRow } from '@/components/settings/pages/general/CheckLineRow'
import { checkView, type CheckLine } from '@/components/settings/pages/general/install-check'
import { developerEmailHref } from '@/lib/setup/developer-email'
import { ensureInstallLink, type InstallLink } from '@/lib/api/install-link'
import { ASSISTANTS, assistantPrompt, scriptFor, tagFor, type FlowSite } from './data'
import type { Route, SetupFlow } from './state'
import { LiveDot, PANE } from './scene'
import { rise } from './motion'

/** A route's name: "I add it myself" is called by the platform the steps are for, or plainly when there is none. */
export function routeName(route: Route, platform: Integration | null): string {
  return route === 'self' ? platform?.name ?? 'I add it myself' : route === 'assistant' ? 'AI assistant' : 'Someone else'
}

/** A route's icon (owner, 03-12-2026: "we need icons when someone clicks on nextjs or ai assitant or send to someone else"). */
function routeIcon(route: Route, platform: Integration | null): ReactNode {
  if (route === 'assistant') return <Sparkle weight="fill" />
  if (route === 'someone') return <PaperPlaneTilt weight="fill" />
  return platform?.icon ?? <Code weight="bold" />
}
const ICON_INK = '[&_svg]:shrink-0 [&_svg]:!fill-current'

export function RouteLabel({ route, platform }: { route: Route; platform: Integration | null }) {
  return (
    <span className={`inline-flex items-center gap-2 [&_svg]:!h-3.5 [&_svg]:!w-3.5 ${ICON_INK}`}>
      {routeIcon(route, platform)}
      {routeName(route, platform)}
    </span>
  )
}

export function RouteIcon({ route, platform }: { route: Route; platform: Integration | null }) {
  return <span className={`contents ${ICON_INK}`}>{routeIcon(route, platform)}</span>
}

/** A numbered step of a route. */
export function Step({ n, children, body }: { n: number; children: ReactNode; body?: ReactNode }) {
  return (
    <li className="flex gap-3.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-white/[0.12] text-xs font-medium tabular-nums text-neutral-300">
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-6 text-neutral-200">{children}</p>
        {body && <div className="mt-3">{body}</div>}
      </div>
    </li>
  )
}

const FILE = 'font-mono text-[13px] text-neutral-100'
// The app's code block and platform picker on a glass sheet: panes of the glass, not the page's solid ground.
const CODE = '!border-white/[0.08] !bg-black/30 [&>div]:!border-white/[0.08] [&_pre]:max-h-[15.5rem] [&_pre]:overflow-y-auto'
const PICKER_ON_GLASS =
  '[&_button[aria-pressed]]:!bg-white/[0.035] [&_button[aria-pressed]:hover]:!bg-white/[0.08] [&_button[aria-pressed=true]]:!bg-white/[0.1]'

/** The platform the steps are for, with the way to another (owner, 03-12-2026: the choice is never only the found one). */
function PlatformRow({ site, flow, onChange }: { site: FlowSite; flow: SetupFlow; onChange: () => void }) {
  const platform = flow.platform
  const found = !!platform && platform.id === flow.detected?.id
  return (
    <div className={`flex items-center justify-between gap-4 px-4 py-3 ${PANE}`} data-platform-row="">
      <span className="flex min-w-0 items-center gap-3.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-white/[0.1] bg-white/[0.03] [&_svg]:h-[18px] [&_svg]:w-[18px]">
          {platform?.icon ?? <Code weight="bold" className="text-neutral-300" />}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-medium text-white">{platform?.name ?? 'Any website'}</span>
          {/* "Any website" and its line are mine (no platform found and none picked): the copy round. */}
          <span className="block text-sm text-neutral-400">
            {found ? `Pulse found it on ${site.domain}.` : platform ? 'You picked it yourself.' : 'The script works on every site.'}
          </span>
        </span>
      </span>
      <button type="button" onClick={onChange} className="shrink-0 text-sm text-neutral-400 underline-offset-4 hover:text-white hover:underline">
        Another platform
      </button>
    </div>
  )
}

/** "I add it myself": the steps for the platform, with the app's own script text and the site's key. */
export function SelfRoute({ site, flow }: { site: FlowSite; flow: SetupFlow }) {
  const [picking, setPicking] = useState(false)
  const platform = flow.platform
  if (picking) {
    const words: PlatformPickerWords = {
      ...INSTALL_PANEL_WORDS,
      heading: `What is ${site.domain} built with?`,
      line: 'Pick your platform for the exact script and where it goes.',
    }
    return (
      <div className={PICKER_ON_GLASS} data-platform-change="">
        <PlatformPicker
          value={platform?.id ?? ''}
          detected={flow.detected?.id ?? ''}
          words={words}
          onPick={(id) => {
            flow.setPlatform(id || flow.detected?.id || '')
            setPicking(false)
          }}
          footer={
            <button type="button" onClick={() => setPicking(false)} className="text-xs font-medium text-neutral-400 hover:text-white">
              Keep {platform?.name ?? 'the script'}
            </button>
          }
        />
      </div>
    )
  }
  const snippet = platform?.snippet
  const deploy = 'Deploy the site. Pulse sees the script by itself.'
  const block = (label: string, code: string) => <CopyBlock label={label} code={code} copiedToast="Script copied to clipboard" className={CODE} />
  let steps: ReactNode
  if (platform && platform.installMethod === 'plugin' && snippet?.cta) {
    steps = (
      <>
        <Step
          n={1}
          body={
            <Button asChild variant="outline" className="h-11 rounded-none px-4">
              <a href={snippet.cta.url} target="_blank" rel="noopener noreferrer" data-plugin-link="">
                {snippet.cta.text}
                <ArrowUpRight className="!h-3.5 !w-3.5 text-neutral-500" />
              </a>
            </Button>
          }
        >
          {snippet.note}
        </Step>
        <Step n={2}>Publish your site. Pulse sees the script by itself.</Step>
      </>
    )
  } else if (platform && snippet?.code) {
    steps = (
      <>
        <Step n={1}>
          Open <span className={FILE}>{snippet.label}</span> in your project.
        </Step>
        <Step n={2} body={block(snippet.label, scriptFor(site, platform))}>
          {platform.id === 'nextjs' ? "Add the script inside the body, after the page's content." : 'Add the script where the example shows it.'}
        </Step>
        <Step n={3}>{deploy}</Step>
      </>
    )
  } else {
    steps = (
      <>
        <Step n={1}>
          {snippet?.note ??
            (snippet?.label ? (
              <>
                Open <span className={FILE}>{snippet.label}</span>.
              </>
            ) : (
              "Open the template that holds your site's head."
            ))}
        </Step>
        <Step n={2} body={block(snippet?.label ?? 'Tracking script', tagFor(site))}>
          Add the script before the closing head tag.
        </Step>
        <Step n={3}>{deploy}</Step>
      </>
    )
  }
  return (
    <div className="space-y-5">
      <PlatformRow site={site} flow={flow} onChange={() => setPicking(true)} />
      <ol className="space-y-5">{steps}</ol>
    </div>
  )
}

/**
 * "My AI assistant adds it" (R43): a button per assistant that opens a new chat with the prompt already entered, and
 * "Copy prompt" for every other tool. The prompt is never shown, only the steps. A click also puts the prompt on the
 * clipboard, so an assistant that ignores the link's prompt still gets it with one paste.
 */
export function AssistantRoute({ site, flow }: { site: FlowSite; flow: SetupFlow }) {
  const [copied, setCopied] = useState(false)
  const prompt = useMemo(() => assistantPrompt(site, flow.platform), [site, flow.platform])
  const put = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      return true
    } catch {
      return false
    }
  }
  const copy = async () => {
    if (await put()) {
      setCopied(true)
      toast.success('Prompt copied to clipboard')
      setTimeout(() => setCopied(false), 2000)
    } else {
      toast.error("Couldn't copy the prompt. Try again.")
    }
  }
  const opened = async (name: string) => {
    if (await put()) toast.success(`${name} opens in a new tab. The prompt is copied too, in case the chat opens empty.`)
  }
  return (
    <ol className="space-y-5">
      <Step
        n={1}
        body={
          <div className="space-y-3" data-assistants="">
            <div className="grid grid-cols-3 gap-3">
              {ASSISTANTS.map((a) => (
                <Button key={a.id} asChild variant="outline" className="h-11 rounded-none px-3">
                  <a href={a.open(prompt)} target="_blank" rel="noopener noreferrer" onClick={() => void opened(a.name)} data-assistant={a.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- a fixed CDN asset, as AppMark draws it */}
                    <img src={a.mark} alt="" width={18} height={18} className="h-[18px] w-[18px] shrink-0 object-contain" />
                    {a.name}
                    <ArrowUpRight className="!h-3.5 !w-3.5 text-neutral-500" />
                  </a>
                </Button>
              ))}
            </div>
            <div className={`flex items-center justify-between gap-4 py-2 pl-4 pr-2 ${PANE}`}>
              <p className="min-w-0 text-sm leading-snug text-neutral-400">Claude Code, Copilot or another tool takes the same prompt.</p>
              <Button onClick={copy} variant="ghost" className="h-9 shrink-0 rounded-none px-3 text-sm">
                {copied ? <CheckCircle weight="fill" /> : <Copy />}
                {copied ? 'Copied' : 'Copy prompt'}
              </Button>
            </div>
          </div>
        }
      >
        Open your assistant. The prompt for {site.domain} is already entered.
      </Step>
      <Step n={2}>Send it. Your assistant adds the script to your project, or shows you where it goes.</Step>
      <Step n={3}>Deploy the site. Pulse sees the script by itself.</Step>
    </ol>
  )
}

/**
 * "Someone else adds it" (R12): the site's private install page, made when this route is opened (one link a site; the
 * site's link as it stands is kept), and the email the app already writes. A link switched off stays off until the
 * person asks for a new one. A person who may not edit the site gets the email only.
 */
export function SomeoneRoute({ site, flow, canEdit }: { site: FlowSite; flow: SetupFlow; canEdit: boolean }) {
  const [link, setLink] = useState<InstallLink | 'loading' | 'failed'>(canEdit ? 'loading' : 'failed')
  const [copied, setCopied] = useState(false)
  const make = async (replace: boolean) => {
    setLink('loading')
    try {
      setLink(await ensureInstallLink(site.id, { replace }))
    } catch {
      setLink('failed')
    }
  }
  useEffect(() => {
    if (canEdit) void make(false)
    // The site's link is made once, when this route opens for the site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site.id, canEdit])
  const url = typeof link === 'object' && link.status === 'live' ? link.url : null
  const copy = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      toast.success('Link copied to clipboard')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Couldn't copy. Select the link and copy it yourself.")
    }
  }
  return (
    <div className="space-y-5">
      <p className="text-[15px] leading-6 text-neutral-200">
        This private page holds the script, the steps for {flow.platform?.name ?? 'any website'} and a check of the site. The
        person you send it to needs no Pulse account.
      </p>
      {canEdit && (
        <div className={`flex items-center gap-3 px-4 py-3 ${PANE}`} data-install-link={typeof link === 'object' ? link.status : link}>
          <Globe className="h-5 w-5 shrink-0 text-neutral-500" />
          {url ? (
            <>
              <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-neutral-200">{url}</span>
              <a href={url} target="_blank" rel="noopener noreferrer" className="shrink-0 text-neutral-400 hover:text-white" aria-label="Open the install page">
                <ArrowSquareOut className="h-4 w-4" />
              </a>
            </>
          ) : link === 'loading' ? (
            <span className="min-w-0 flex-1 text-sm text-neutral-500">Making the link</span>
          ) : (
            <>
              {/* Mine, for states the lab did not draw: the copy round. */}
              <span className="min-w-0 flex-1 text-sm text-neutral-400">
                {typeof link === 'object' && link.status === 'off' ? 'The link is switched off.' : "The link couldn't be made just now."}
              </span>
              <button type="button" onClick={() => void make(typeof link === 'object' && link.status === 'off')} className="shrink-0 text-sm text-neutral-300 hover:text-white">
                {typeof link === 'object' && link.status === 'off' ? 'Make a new link' : 'Try again'}
              </button>
            </>
          )}
        </div>
      )}
      <div className={`grid gap-3 ${canEdit ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {canEdit && (
          <Button onClick={copy} disabled={!url} className="h-11 rounded-none">
            {copied ? <CheckCircle weight="fill" /> : <Copy />}
            {copied ? 'Copied' : 'Copy the link'}
          </Button>
        )}
        <Button asChild variant="outline" className="h-11 rounded-none">
          <a href={developerEmailHref(site.domain, site.siteKey)}>
            <MailIcon />
            Email it
          </a>
        </Button>
      </div>
      <p className="text-sm leading-relaxed text-neutral-400">
        "Email it" opens your own mail app with the message written. Pulse sends nothing and never sees the address.
      </p>
    </div>
  )
}

export function RouteBody({ route, site, flow, canEdit }: { route: Route; site: FlowSite; flow: SetupFlow; canEdit: boolean }) {
  if (route === 'assistant') return <AssistantRoute site={site} flow={flow} />
  if (route === 'someone') return <SomeoneRoute site={site} flow={flow} canEdit={canEdit} />
  return <SelfRoute site={site} flow={flow} />
}

/**
 * The four steps of the install check in the app's own rows and sentences. The two that send a person to Settings
 * ("Add the script") lose their link here, as the script is on the same screen. A check that finds no script while
 * nobody has said it is in yet reads as a step still open, not as a fault (the lab's `calm`): the looks by themselves
 * say "not on the page yet"; a look the person asked for ("Look now") gets the app's own sentence.
 */
export function useCheckView(site: FlowSite, flow: SetupFlow, asked: boolean): { head: string; lines: CheckLine[] } | null {
  return useMemo(() => {
    const view = checkView(flow.check, site.domain, Date.now(), 'banner')
    if (!view) return null
    const lines = view.lines.map((l) => (l.fix === 'script' || l.fix === 'directives' ? { ...l, fix: null } : l))
    if (asked) return { head: view.head, lines }
    return {
      head: view.head,
      lines: lines.map((l) =>
        l.key === 'tag' && l.tone === 'fail' ? { ...l, tone: 'waiting', caption: 'The script is not on the page yet. Pulse looks again by itself.', fix: null } : l,
      ),
    }
  }, [flow.check, site.domain, asked])
}

export function CheckRows({ view }: { view: { head: string; lines: CheckLine[] } | null }) {
  if (!view) return null
  return (
    <div className="mt-2 grid gap-x-8 sm:grid-cols-2">
      {view.lines.map((line) => (
        <CheckLineRow key={line.key} line={line} />
      ))}
    </div>
  )
}

/** What Pulse saw without a check: a visit from the person's own computer, or visits from another address. */
export function Seen({ site, flow }: { site: FlowSite; flow: SetupFlow }) {
  if (!flow.seen || flow.live) return null
  if (flow.seen.other) {
    return (
      <div className={`px-4 py-3.5 ${PANE}`} style={rise()} data-seen="other">
        <p className="text-[15px] font-medium text-white">Visits are arriving from {flow.seen.other}</p>
        <p className="mt-1 text-sm leading-relaxed text-neutral-400">
          This site is set up as {site.domain}, so Pulse does not count them yet. You can change the address in Settings until
          the first visit is counted.
        </p>
      </div>
    )
  }
  if (flow.seen.local) {
    return (
      <div className={`flex gap-3.5 px-4 py-3.5 ${PANE}`} style={rise()} data-seen="local">
        <Laptop className="mt-0.5 h-5 w-5 shrink-0 text-brand-orange" />
        <div>
          <p className="text-[15px] font-medium text-white">The script works on your computer</p>
          <p className="mt-1 text-sm leading-relaxed text-neutral-400">
            Pulse saw a visit from localhost. Visits are counted once {site.domain} itself sends them, so publish the site to
            start.
          </p>
        </div>
      </div>
    )
  }
  return null
}

/** The dashboard's live dot with the line that says a first visit came in. */
export function FirstVisitLine({ site }: { site: FlowSite }) {
  return (
    <p className="flex items-center gap-2.5 text-sm text-neutral-300" data-first-visit="">
      <LiveDot />
      {site.domain} sent its first visit
    </p>
  )
}
