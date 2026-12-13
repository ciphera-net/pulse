'use client'

// The three routes of the setup flow (picks R40 to R43) and what the screen says about the check: the lab's parts
// (Pulse/docs/data/02-12-2026-onboarding-flow-lab/lab/parts.tsx) with the site's own values. Words the lab did not
// draw (a person who may not edit the site) are marked where they
// stand: they go to the copy round with the rest.
import { useMemo, useState, type ReactNode } from 'react'
import { Button, MailIcon, toast } from '@ciphera-net/facet'
import { ArrowUpRight, CheckCircle, Code, Copy, Laptop, PaperPlaneTilt, Sparkle } from '@phosphor-icons/react'
import { CopyBlock } from '@/components/ui/CopyBlock'
import { INSTALL_PANEL_WORDS, PlatformPicker, type PlatformPickerWords } from '@/components/sites/PlatformPicker'
import type { Integration } from '@/lib/integrations'
import { CheckLineRow } from '@/components/settings/pages/general/CheckLineRow'
import { checkView, type CheckLine } from '@/components/settings/pages/general/install-check'
import { developerEmailHref } from '@/lib/setup/developer-email'
import { changeSiteAddress, type SiteAddressChange } from '@/lib/api/site-address'
import { refusalLine } from '@/lib/setup/address-refusal'
import { installPatch, patchAnswer, patchTemplate, type InstallPatch, type PatchTemplate } from '@/lib/install-patch'
import { FileQuestion, INSTALL_FILE_WORDS, InstallFileBlock, WordsText, applyWords, floorLine, pluginIntro } from '@/components/sites/InstallFile'
import { GitHubSetupScreen, GitHubWayIn } from '@/components/sites/github-edition'
import { ASSISTANTS, assistantPrompt, scriptFor, tagFor, type FlowSite } from './data'
import type { Route, SetupFlow } from './state'
import { LiveDot, PANE } from './scene'
import { rise } from './motion'

/** A route's name: "I add it myself" is called by the platform the steps are for, or plainly when there is none. */
export function routeName(route: Route, platform: Integration | null): string {
  return route === 'self' ? platform?.name ?? 'I add it myself' : route === 'assistant' ? 'AI assistant' : 'Someone else'
}

/** A route's icon: each of the three answers carries one (R43). */
function routeIcon(route: Route, platform: Integration | null): ReactNode {
  if (route === 'assistant') return <Sparkle weight="fill" />
  if (route === 'someone') return <PaperPlaneTilt weight="fill" />
  return platform?.icon ?? <Code weight="bold" />
}
/** An icon in the route cards' ink: the tile's own grey, whatever weight the icon is drawn in. */
export const ICON_INK = '[&_svg]:shrink-0 [&_svg]:!fill-current'

// On a phone the three route tabs share the width they are given, each with its icon above its word (R120): Facet's
// Switcher has no full-width mode, so its segments are reached through the class it passes to its track. Every switcher
// of RouteLabel takes it: the label stacks its icon on a phone, and only these classes give the tab the height and
// width that stack needs (without them the tabs keep one line's height and the icon is cut, 08-12-2026).
export const PHONE_TABS =
  'max-sm:flex max-sm:w-full max-sm:[&>button]:h-auto max-sm:[&>button]:min-w-0 max-sm:[&>button]:flex-1 max-sm:[&>button]:whitespace-normal max-sm:[&>button]:px-1 max-sm:[&>button]:py-2.5'

export function RouteLabel({ route, platform }: { route: Route; platform: Integration | null }) {
  return (
    // On a phone the icon stands above the word, so three tabs fit the sheet's width (R120).
    <span className={`inline-flex items-center gap-2 max-sm:flex-col max-sm:gap-1.5 max-sm:text-center max-sm:text-[13px] max-sm:leading-tight [&_svg]:!h-3.5 [&_svg]:!w-3.5 ${ICON_INK}`}>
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
// The setup's grey line (the "someone else" route's) and its text link ("Another platform", without its phone line).
const GREY = 'text-sm leading-relaxed text-neutral-400'
const TEXT_LINK = 'shrink-0 text-sm text-neutral-400 underline-offset-4 hover:text-white hover:underline'

/**
 * Step 8's file (R199 to R201, R233 to R235; Pulse/docs/plans/08-12-2026-patch-download-look-round.md): the floor or
 * the plugin's second way, the question where the platform has one, the file in the code block with the patch and the
 * command in its foot, and the line on where to run them. The layout steps stay one click away under it, except for
 * Docusaurus, whose first way is its plugin. Above it all, a row of its own: Pulse opens a pull request on GitHub
 * (R306, the GitHub App connection's beta), with the file as the other way.
 */
function FileSteps({
  template,
  patch,
  answer,
  onAnswer,
  onLayout,
  onTaken,
  plugin,
  wayIn,
}: {
  template: PatchTemplate
  patch: InstallPatch
  answer: string
  onAnswer: (value: string) => void
  onLayout?: () => void
  onTaken?: () => void
  plugin: boolean
  /** The pull request's row above the file (components/sites/github-edition.tsx), or nothing. */
  wayIn?: ReactNode
}) {
  return (
    <div className={plugin ? 'mt-5 space-y-3' : 'space-y-3'} data-install-file="">
      {wayIn}
      <p className={GREY} data-install-file-floor="">
        {plugin ? pluginIntro(template, answer) : floorLine(template, answer)}
      </p>
      {template.question && <FileQuestion question={template.question} answer={answer} onAnswer={onAnswer} textClass="text-sm text-neutral-300" codeClass={FILE} />}
      <InstallFileBlock patch={patch} copiedToast="Script copied to clipboard" onTaken={onTaken} className={CODE} />
      <p className={GREY} data-install-file-apply="">
        <WordsText words={applyWords(template)} codeClass={FILE} />
      </p>
      {onLayout && (
        <button type="button" onClick={onLayout} className={TEXT_LINK} data-install-file-layout="">
          {INSTALL_FILE_WORDS.layout}
        </button>
      )}
    </div>
  )
}

/** The platform the steps are for, with the way to another: the choice is never only the platform Pulse found. */
function PlatformRow({ site, flow, onChange }: { site: FlowSite; flow: SetupFlow; onChange: () => void }) {
  const platform = flow.platform
  const found = !!platform && platform.id === flow.detected?.id
  return (
    <div className={`flex items-center justify-between gap-4 px-4 py-3 max-sm:flex-wrap max-sm:gap-y-1.5 ${PANE}`} data-platform-row="">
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
      {/* On a phone it has its own line, under the platform's name (R120): 50 px is the icon's 36 and the 14 between. */}
      <button type="button" onClick={onChange} className="shrink-0 text-sm text-neutral-400 underline-offset-4 hover:text-white hover:underline max-sm:basis-full max-sm:pl-[50px] max-sm:text-left">
        Another platform
      </button>
    </div>
  )
}

/**
 * "I add it myself": the steps for the platform, with the app's own script text and the site's key. A code framework
 * with a template in lib/install-patch.ts gets the file that adds the script instead (step 8), its layout steps one
 * click away; every other platform keeps its steps as they were, with nothing about a patch.
 */
export function SelfRoute({ site, flow, onCopy }: { site: FlowSite; flow: SetupFlow; onCopy?: () => void }) {
  const [picking, setPicking] = useState(false)
  // The answer to each platform's question, by platform, so another platform starts from its own first answer.
  const [answers, setAnswers] = useState<Record<string, string>>({})
  // The platform whose layout steps the person opened ("Add the tag to your layout yourself").
  const [layoutFor, setLayoutFor] = useState<string | null>(null)
  const platform = flow.platform
  const template = patchTemplate(platform?.id)
  const answer = template ? patchAnswer(template, answers[template.platform]) : ''
  const patch = template && layoutFor !== template.platform ? installPatch(template.platform, site.domain, site.siteKey, answer) : null
  const fileSteps = (plugin: boolean) =>
    template &&
    patch && (
      <FileSteps
        template={template}
        patch={patch}
        answer={answer}
        onAnswer={(value) => setAnswers((a) => ({ ...a, [template.platform]: value }))}
        onLayout={plugin ? undefined : () => setLayoutFor(template.platform)}
        onTaken={onCopy}
        plugin={plugin}
        wayIn={GitHubWayIn && <GitHubWayIn site={site} />}
      />
    )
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
  const block = (label: string, code: string) => (
    <CopyBlock label={label} code={code} copiedToast="Script copied to clipboard" onCopy={onCopy} className={CODE} />
  )
  let steps: ReactNode
  if (platform && platform.installMethod === 'plugin' && snippet?.cta) {
    steps = (
      <>
        <Step
          n={1}
          body={
            <>
              <Button asChild variant="outline" className="h-11 rounded-none px-4">
                <a href={snippet.cta.url} target="_blank" rel="noopener noreferrer" className="group" data-plugin-link="">
                  {snippet.cta.text}
                  <ArrowUpRight className="!h-3.5 !w-3.5 text-neutral-500 group-hover:text-brand-ink" />
                </a>
              </Button>
              {/* Docusaurus: the plugin first, the file the second way inside the same step (R201). */}
              {fileSteps(true)}
            </>
          }
        >
          {snippet.note}
        </Step>
        <Step n={2}>Publish your site. Pulse sees the script by itself.</Step>
      </>
    )
  } else if (patch) {
    steps = (
      <>
        <Step n={1} body={fileSteps(false)}>
          {INSTALL_FILE_WORDS.step}
        </Step>
        <Step n={2}>{deploy}</Step>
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
  const body = (
    <div className="space-y-5">
      <PlatformRow site={site} flow={flow} onChange={() => setPicking(true)} />
      <ol className="space-y-5">{steps}</ol>
    </div>
  )
  // Back from GitHub, and while the site has a pull request Pulse opened, the GitHub screens stand in the body's place
  // (the board's screens 3 to 6); "Add the file yourself" brings the body back.
  if (!GitHubSetupScreen) return body
  return (
    <GitHubSetupScreen site={site} codeClass={CODE} onLayout={() => setLayoutFor(template?.platform ?? null)}>
      {body}
    </GitHubSetupScreen>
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
                  <a href={a.open(prompt)} target="_blank" rel="noopener noreferrer" className="group" onClick={() => void opened(a.name)} data-assistant={a.id}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- a fixed CDN asset, as AppMark draws it */}
                    <img src={a.mark} alt="" width={18} height={18} className="h-[18px] w-[18px] shrink-0 object-contain" />
                    {a.name}
                    <ArrowUpRight className="!h-3.5 !w-3.5 text-neutral-500 group-hover:text-brand-ink" />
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
 * "Someone else adds it": the email the app already writes (`developerEmailHref`), opened in the person's own mail
 * app. There is no page behind a link any more. Every member sees the same route, as the email needs no edit right.
 */
export function SomeoneRoute({ site }: { site: FlowSite }) {
  return (
    <div className="space-y-5">
      <p className="text-[15px] leading-6 text-neutral-200">
        {`The email holds the script for ${site.domain}, where it goes and a link to every platform's guide. Once it's on the site, the first visit shows here.`}
      </p>
      <Button asChild variant="outline" className="h-11 w-full rounded-none">
        <a href={developerEmailHref(site.domain, site.siteKey)}>
          <MailIcon />
          Email it
        </a>
      </Button>
      <p className="text-sm leading-relaxed text-neutral-400">
        {'"Email it" opens your own mail app with the message written. Pulse sends nothing and never sees the address.'}
      </p>
    </div>
  )
}

export function RouteBody({
  route,
  site,
  flow,
  onCopy,
}: {
  route: Route
  site: FlowSite
  flow: SetupFlow
  /** The script was copied from the steps (the sign-up funnel's event). */
  onCopy?: () => void
}) {
  if (route === 'assistant') return <AssistantRoute site={site} flow={flow} />
  if (route === 'someone') return <SomeoneRoute site={site} />
  return <SelfRoute site={site} flow={flow} onCopy={onCopy} />
}

/**
 * The four steps of the install check in the app's own rows and sentences. The two that send a person to Settings
 * ("Add the script") lose their link here, as the script is on the same screen. A check that finds no script while
 * nobody has said it is in yet reads as a step still open, not as a fault (the lab's `calm`): the looks by themselves
 * say "not on the page yet"; a look the person asked for ("Look now") gets the app's own sentence.
 */
export function useCheckView(site: FlowSite, flow: SetupFlow, asked: boolean): { head: string; lines: CheckLine[] } | null {
  return useMemo(() => {
    // The time of the check is read inside checkView, as the dashboard's install banner reads it.
    const view = checkView(flow.check, site.domain, undefined, 'banner')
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

// Why a change of address was not made: one set of words with the Address row in Settings (lib/setup/address-refusal.ts).
export { refusalLine }

/** The other address as the button names it and as the change sends it: without `www.`, as new sites are stored (R49). */
export const bareHost = (host: string): string => host.replace(/^www\./i, '')

const keepKey = (siteId: string) => `pulse_setup_keep_address_${siteId}`

/**
 * What Pulse saw without a check: a visit from the person's own computer, or visits from another address. For another
 * address, the lab's two buttons: "Use" changes the site's address to it (R10, until the first visit), "Keep" says the
 * site's address is right and puts the panel away for that address on this browser. Only a person who may edit the
 * site gets the buttons.
 */
export function Seen({
  site,
  flow,
  canEdit,
  onAddressChanged,
}: {
  site: FlowSite
  flow: SetupFlow
  canEdit: boolean
  /** The site's address was changed to `host`: the caller reads the site again. */
  onAddressChanged: (host: string) => void | Promise<void>
}) {
  const [kept, setKept] = useState<string | null>(() => {
    try {
      return localStorage.getItem(keepKey(site.id))
    } catch {
      return null
    }
  })
  const [changing, setChanging] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  if (!flow.seen || flow.live) return null
  const other = flow.seen.other
  if (other && kept !== other) {
    const target = bareHost(other)
    const use = async () => {
      setChanging(true)
      setRefused(null)
      let answer: SiteAddressChange
      try {
        answer = await changeSiteAddress(site.id, target)
      } catch {
        toast.error("Couldn't change the address. Try again.")
        setChanging(false)
        return
      }
      if (answer.change !== 'ok') {
        setRefused(refusalLine(answer, site.domain, target))
        setChanging(false)
        return
      }
      // The change is made. Reading the site again is the page's own business: a failure there is said as such.
      toast.success(`The site's address is ${answer.host} now.`)
      try {
        await onAddressChanged(answer.host)
      } catch {
        toast.error('The address is changed. Reload the page to see it everywhere.')
      } finally {
        setChanging(false)
      }
    }
    const keep = () => {
      setKept(other)
      try {
        localStorage.setItem(keepKey(site.id), other)
      } catch {
        // Storage that cannot be written costs the memory only: the panel is away until the page is loaded again.
      }
    }
    return (
      <div className={`px-4 py-3.5 ${PANE}`} style={rise()} data-seen="other">
        <p className="text-[15px] font-medium text-white">Visits are arriving from {other}</p>
        <p className="mt-1 text-sm leading-relaxed text-neutral-400">
          This site is set up as {site.domain}, so Pulse does not count them yet.{' '}
          {/* The second sentence for a person who may not edit the site is mine: the copy round. */}
          {canEdit ? 'Which address is right?' : 'Someone who can edit the site can change its address in Settings.'}
        </p>
        {canEdit && (
          <div className="mt-3 flex flex-wrap gap-3">
            <Button onClick={use} isLoading={changing} className="h-10 rounded-none px-4 text-sm" data-seen-use="">
              Use {target}
            </Button>
            <Button onClick={keep} disabled={changing} variant="outline" className="h-10 rounded-none px-4 text-sm" data-seen-keep="">
              Keep {site.domain}
            </Button>
          </div>
        )}
        {refused && (
          <p className="mt-2 text-sm text-red-400" role="alert" data-seen-refused="">
            {refused}
          </p>
        )}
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
