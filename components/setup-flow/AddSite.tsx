'use client'

// Adding a site, for the teams with the setup flow's beta (part 5; the approved drawing: R56 option 2 "In the
// app", R61 the timezone's country flag, R65 the facts on the left and the right block only the site, taller). The
// address is looked at before anything is added (R9: look and confirm, never block), with the signed-in look-up
// (lib/api/site-lookup.ts), and creating the site stays the judge. After "Add site" the new site's own page opens,
// where the setup stands inside the dashboard until its first visit (R42).
//
// The right block shows the site's icon and name (R78), and the first screen of its home page over them once Pulse has
// drawn it (R80; Pulse/docs/plans/05-12-2026-site-picture-before-creation-design.md): the look asks for a picture, its
// answer carries a ticket, and the block asks with the ticket until the picture comes. When none comes, the icon and
// name stay, which is never an error.
//
// The field, the wait, "could not open" and the found card are the sign-up page's own (id-frontend
// components/pulse-signup/site.tsx), in the app's blocks instead of its glass.
//
// An address whose site is in the team's own bin offers "Restore it" (R255, words R262) to a person who may edit
// sites and whose role sees that site (the look-up then names its id): one press restores it and opens its page.
// Anyone else keeps the way to the sites, where the bin is.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ClipboardEvent, type FormEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, Browser, Check, CircleNotch, Globe, Stack } from '@phosphor-icons/react'
import { Button, InputGroup, InputGroupAddon, InputGroupInput, Select } from '@ciphera-net/facet'
import { AppLink } from '@/components/AppLink'
import { SkeletonCard } from '@/components/skeleton/primitives'
import { AGREED_LIMIT_NOTICE } from '@/lib/site-limit'
import { hasFeature } from '@/lib/edition'
import { SiteFavicon } from '@/components/sites/SiteFavicon'
import { fetchSitePicture, lookupSite, type SiteLookup, type SitePicture } from '@/lib/api/site-lookup'
import { createSite, restoreSite } from '@/lib/api/sites'
import { siteCreateError } from '@/lib/api/siteErrors'
import { useCan } from '@/lib/auth/permissions'
import { getIntegration } from '@/lib/integrations'
import { addable, limitLines, typedHost, type Look } from '@/lib/setup/add-site'
import type { SiteHandoff } from '@/lib/setup/chosen-site'
import { useRefreshSiteLists, useSitesCache } from '@/lib/swr/sites'
import { getFilterValueIcon } from '@/lib/utils/icons'
import { browserTimeZone, timezoneGroupsFor } from '@/lib/utils/timezones'
import { trackSiteCreatedFromDashboard } from '@/lib/welcomeAnalytics'
import { FLOW_KEYFRAMES, fade, rise } from './motion'
import { TeamMark } from './TeamMark'

// A dashboard block's own frame (components/dashboard/__tests__/frame-blocks.test.tsx pins these classes).
export const BLOCK = 'glass-block flex min-w-0 flex-col rounded-none border border-white/[0.08] p-6'
export const FIELD = 'bg-white/[0.02]'
const CARD = 'border border-white/[0.08] bg-white/[0.03]'
/** The slot a fact's mark stands in: 16 px, whatever the mark is (the site's icon, the registry's logo, a flag). */
export const FACT_MARK = 'flex h-4 w-4 shrink-0 items-center justify-center [&_img]:h-4 [&_img]:w-4 [&_svg]:h-4 [&_svg]:w-4'
const FIELD_ID = 'add-address'
/** The device's zone does not change while the page is open: nothing to listen to. */
const noChanges = () => () => {}

/** The site's icon in its square, as the sign-up page draws it. */
function SiteMark({ host, name, size = 40, glyph = 24 }: { host: string; name?: string; size?: number; glyph?: number }) {
  return (
    <span className="flex shrink-0 items-center justify-center border border-border bg-neutral-900" style={{ width: size, height: size }}>
      <SiteFavicon domain={host} name={name} size={glyph} />
    </span>
  )
}

interface AddSite {
  typed: string
  look: Look
  kept: boolean
  /** What "Add site" creates, or null while it may not be pressed. */
  target: { host: string; name: string } | null
  timezone: string
  adding: boolean
  /** A site from the bin is being restored (R262): the field waits, and its page opens when it is back. */
  restoring: boolean
  error: string | null
  type: (value: string) => void
  submit: (e: FormEvent) => void
  paste: (e: ClipboardEvent<HTMLInputElement>) => void
  again: () => void
  keep: () => void
  change: () => void
  setTimezone: (tz: string) => void
  create: () => void
  restore: (siteId: string, host: string) => void
}

function useAddSite(): AddSite {
  const router = useRouter()
  const { addSite } = useSitesCache()
  const refreshSiteLists = useRefreshSiteLists()
  const [typed, setTyped] = useState('')
  const [look, setLook] = useState<Look>({ kind: 'idle' })
  const [kept, setKept] = useState(false)
  // The device's zone, read in the browser only: the server's Intl would prerender another zone and trip hydration.
  // The person's own pick, once made, stands over it.
  const deviceZone = useSyncExternalStore(noChanges, browserTimeZone, () => '')
  const [chosenZone, setTimezone] = useState<string | null>(null)
  const timezone = chosenZone ?? deviceZone
  const [adding, setAdding] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Each look is numbered: an answer for an address the person has typed over or looked at again is dropped.
  const run = useRef(0)

  const lookUp = useCallback(async (value: string) => {
    const text = value.trim()
    if (!text) return
    const mine = ++run.current
    setKept(false)
    setError(null)
    setLook({ kind: 'looking', typed: text })
    try {
      // The right block shows the site's first screen, so the look asks for one (R80).
      const answer = await lookupSite(text, { picture: true })
      if (run.current === mine) setLook({ kind: 'answer', typed: text, answer })
    } catch {
      // The look-up did not answer: the person is told, and may still add the address (R9).
      if (run.current === mine) setLook({ kind: 'failed', typed: text })
    }
  }, [])

  const target = addable(look, kept)

  return {
    typed,
    look,
    kept,
    target,
    timezone,
    adding,
    restoring,
    error,
    type: (value) => {
      run.current++
      setTyped(value)
      setKept(false)
      setError(null)
      setLook({ kind: 'idle' })
    },
    submit: (e) => {
      e.preventDefault()
      if (look.kind !== 'looking' && !adding && !restoring) void lookUp(typed)
    },
    // A pasted address is looked at at once, as on the sign-up page. Text with a space in it is pasted as it is.
    paste: (e) => {
      const text = e.clipboardData.getData('text').trim()
      if (!text || /\s/.test(text) || adding || restoring) return
      e.preventDefault()
      setTyped(text)
      void lookUp(text)
    },
    again: () => void lookUp(typed),
    keep: () => setKept(true),
    change: () => {
      run.current++
      setLook({ kind: 'idle' })
      setKept(false)
      setError(null)
      document.getElementById(FIELD_ID)?.focus()
    },
    setTimezone,
    create: () => {
      if (!target || adding) return
      setAdding(true)
      setError(null)
      createSite({ name: target.name, domain: target.host, timezone: timezone || browserTimeZone() })
        .then((site) => {
          // Into the shared list now: the site menu and the home page read it.
          void addSite(site)
          trackSiteCreatedFromDashboard()
          router.push(`/sites/${site.id}`)
        })
        .catch((err: unknown) => {
          setError(siteCreateError(err).message)
          setAdding(false)
        })
    },
    restore: (siteId, host) => {
      if (restoring || adding) return
      setRestoring(true)
      setError(null)
      restoreSite(siteId).then(
        async () => {
          // Back among the team's sites: both lists are read again first, so the site menu and the home page show it,
          // then its page opens. A list that fails to load here is read again on its own later; the site stays restored.
          await refreshSiteLists().catch(() => undefined)
          router.push(`/sites/${siteId}`)
        },
        () => {
          setError(`Pulse could not restore ${host} just now. Try again in a moment.`)
          setRestoring(false)
        },
      )
    },
  }
}

/** The sign-up page's own field: an address, and the button that looks it up. */
function AddressField({ add }: { add: AddSite }) {
  const looking = add.look.kind === 'looking'
  const invalid = add.look.kind === 'answer' && add.look.answer.add === 'invalid'
  return (
    <form onSubmit={add.submit}>
      <InputGroup className={`h-14 ${FIELD}`}>
        <InputGroupAddon align="inline-start" className="pl-4">
          <Globe className="!size-5 text-neutral-500" />
        </InputGroupAddon>
        <InputGroupInput
          id={FIELD_ID}
          value={add.typed}
          onChange={(e) => add.type(e.target.value)}
          onPaste={add.paste}
          autoFocus
          disabled={add.adding || add.restoring}
          placeholder="yoursite.com"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={invalid || undefined}
          className="h-full text-lg md:text-lg"
        />
        <InputGroupAddon align="inline-end" className="!mr-0 pr-[5px]">
          <Button type="submit" disabled={looking || add.adding || add.restoring} aria-label="Look up this site" className="h-11 w-11 rounded-none p-0 [&_svg]:size-5">
            {looking ? <CircleNotch className="animate-spin" /> : <ArrowRight weight="bold" />}
          </Button>
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}

/** The site as it will be added: its icon, its name, a short line, and the way back to the field. */
function SiteCard({ add, host, name, status, line }: { add: AddSite; host: string; name: string; status: ReactNode; line: string }) {
  return (
    <div className={`flex items-center justify-between gap-4 px-4 py-3 ${CARD}`} style={rise()} data-add-card="">
      <span className="flex min-w-0 items-center gap-3.5">
        <SiteMark host={host} name={name} />
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="truncate text-[15px] font-medium text-white">{name}</span>
            {status}
          </span>
          <span className="block break-words text-sm text-neutral-400">{line}</span>
        </span>
      </span>
      <button
        type="button"
        onClick={add.change}
        disabled={add.adding}
        aria-label="Change the address"
        className="shrink-0 text-sm text-neutral-400 underline-offset-4 hover:text-white hover:underline disabled:pointer-events-none"
      >
        Change
      </button>
    </div>
  )
}

/** An answer with a sentence, its line, and what the person can do. */
function Note({ lead, line, children }: { lead: string; line?: string | null; children?: ReactNode }) {
  return (
    <div className={`px-4 py-4 ${CARD}`} style={rise()} data-add-note="">
      <p className="text-[15px] font-medium text-white">{lead}</p>
      {line && <p className="mt-1 text-sm text-neutral-400">{line}</p>}
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

const OUTLINE = 'h-10 rounded-none px-4 text-sm font-medium'

/** What the look says, under the field. */
function Answer({ add }: { add: AddSite }) {
  const canBilling = useCan('billing.view')
  const canRestore = useCan('sites.edit')
  const { look } = add
  if (look.kind === 'idle') return null
  if (look.kind === 'looking') {
    return (
      <div className={`flex items-center gap-3.5 px-4 py-3 ${CARD}`} style={rise(200)} data-add-looking="">
        <SkeletonCard className="h-10 w-10 shrink-0" />
        <span className="text-sm text-neutral-400">Looking at {look.typed}</span>
      </div>
    )
  }
  if (look.kind === 'failed') {
    const host = typedHost(look.typed)
    if (add.kept) return <SiteCard add={add} host={host} name={host} status={null} line="Pulse could not look at this address yet" />
    return (
      <Note lead="Pulse could not look at this address just now." line="You can try again, or add it as you typed it.">
        <Button variant="outline" onClick={add.again} className={OUTLINE}>
          Try again
        </Button>
        <Button variant="outline" onClick={add.keep} className={OUTLINE}>
          Use this address
        </Button>
      </Note>
    )
  }
  return <Answered add={add} answer={look.answer} canBilling={canBilling} canRestore={canRestore} />
}

function Answered({ add, answer, canBilling, canRestore }: { add: AddSite; answer: SiteLookup; canBilling: boolean; canRestore: boolean }) {
  switch (answer.add) {
    case 'invalid':
      return (
        <p role="alert" className="text-sm text-red-400" style={rise(200)}>
          Enter an address like example.com.
        </p>
      )
    case 'yours':
      return (
        <Note lead={`${answer.host} is already one of your sites.`} line="You can open it, or add another address.">
          <Button asChild variant="outline" className={OUTLINE}>
            <AppLink href={`/sites/${answer.site_id}`}>Open {answer.host}</AppLink>
          </Button>
        </Note>
      )
    case 'pending_deletion': {
      // R262: restored in one press, where the look-up named the site (the asker's role sees it) and the person may
      // edit sites (the restore route's permission).
      const siteId = answer.site_id
      if (siteId && canRestore) {
        return (
          <Note lead={`${answer.host} is in your bin.`} line="You deleted it recently. Restore it to get its history back, or add another address.">
            <Button
              variant="outline"
              onClick={() => add.restore(siteId, answer.host)}
              disabled={add.restoring}
              isLoading={add.restoring}
              className={OUTLINE}
              data-add-restore=""
            >
              Restore it
            </Button>
          </Note>
        )
      }
      return (
        <Note lead={`${answer.host} is in your bin.`} line="You deleted it recently. You can restore it from your sites, or add another address.">
          <Button asChild variant="outline" className={OUTLINE}>
            <AppLink href="/">Open your sites</AppLink>
          </Button>
        </Note>
      )
    }
    case 'taken':
      return <Note lead={`${answer.host} is already on Pulse in another team.`} line="Ask an admin of that team for a seat, or add another address." />
    case 'limit': {
      const { lead, more } = limitLines(answer.limit, AGREED_LIMIT_NOTICE)
      return (
        <Note lead={lead} line={more}>
          {!answer.limit.agreed && hasFeature('billing') && (
            <Button asChild variant="outline" className={OUTLINE}>
              <AppLink href={canBilling ? '/settings/organization/billing' : '/pricing'}>See the plans</AppLink>
            </Button>
          )}
        </Note>
      )
    }
    case 'ok': {
      const seen = answer.look
      const target = add.target
      if (seen.status === 'found' && target) {
        const platform = seen.platform?.name
        const status = (
          <span className="flex shrink-0 items-center gap-1 text-xs text-neutral-400">
            <Check weight="bold" className="h-3.5 w-3.5 text-brand-orange" />
            Found
          </span>
        )
        return <SiteCard add={add} host={answer.host} name={target.name} status={status} line={platform ? `${answer.host} runs on ${platform}` : answer.host} />
      }
      if (seen.status === 'unchecked') {
        return <SiteCard add={add} host={answer.host} name={answer.host} status={null} line="Pulse could not look at it just now" />
      }
      // Could not open: never a dead end (R9). "Use this address" goes on with it as typed.
      if (add.kept) return <SiteCard add={add} host={answer.host} name={answer.host} status={null} line="Pulse could not open this address yet" />
      return (
        <Note lead={`Pulse could not open ${answer.host}.`} line="Check the spelling. If the site is not live yet, you can go on with this address.">
          <Button variant="outline" onClick={add.keep} className={OUTLINE}>
            Use this address
          </Button>
        </Note>
      )
    }
  }
}

/**
 * The three facts (R56, R61, R65: on the left, under the answer). Each carries its mark before its value: the site's
 * own icon, the platform's logo from the integrations registry, and the country's flag the dashboard draws for a
 * timezone (`getFilterValueIcon`). Before the look-up has read them, the two it reads keep a grey mark.
 */
function Facts({ add }: { add: AddSite }) {
  const [editing, setEditing] = useState(false)
  const { look, target } = add
  const found = look.kind === 'answer' && look.answer.add === 'ok' && look.answer.look.status === 'found' ? look.answer.look : null
  const platform = found?.platform ? getIntegration(found.platform.id) : null
  const unread = (text: string) => <span className="text-neutral-600">{text}</span>
  return (
    <dl className="mt-6 grid grid-cols-[auto,1fr] items-center gap-x-6 gap-y-2.5 text-sm" data-add-facts="">
      <dt className="text-neutral-500">Name</dt>
      <dd className="flex min-w-0 items-center gap-2 text-white" data-add-fact="name">
        <span className={FACT_MARK}>{target ? <SiteFavicon domain={target.host} name={target.name} size={16} /> : <Browser className="text-neutral-600" />}</span>
        {target ? <span className="truncate">{target.name}</span> : unread('Read from the site')}
      </dd>
      <dt className="text-neutral-500">Built with</dt>
      <dd className="flex min-w-0 items-center gap-2 text-white" data-add-fact="platform">
        <span className={FACT_MARK}>{found?.platform ? (platform?.icon ?? <Stack className="text-neutral-400" />) : <Stack className="text-neutral-600" />}</span>
        {found?.platform ? found.platform.name : unread(target ? 'Not known yet' : 'Read from the site')}
      </dd>
      <dt className="text-neutral-500">Timezone</dt>
      <dd className="flex min-w-0 items-center gap-2 text-white" data-add-fact="timezone">
        {editing ? (
          <Select
            id="add-timezone"
            value={add.timezone}
            onChange={(tz) => {
              add.setTimezone(tz)
              setEditing(false)
            }}
            groups={timezoneGroupsFor(add.timezone)}
            aria-label="Timezone"
            className="w-full"
          />
        ) : (
          <>
            <span className={FACT_MARK}>{add.timezone ? getFilterValueIcon('timezone', add.timezone) : null}</span>
            <span className="truncate">{add.timezone}</span>
            <button
              type="button"
              onClick={() => setEditing(true)}
              disabled={add.adding || !add.timezone}
              aria-label="Change the timezone"
              className="ml-1 text-xs text-neutral-400 underline-offset-4 hover:text-white hover:underline disabled:pointer-events-none"
            >
              Change
            </button>
          </>
        )}
      </dd>
    </dl>
  )
}

/** How often a picture being drawn is asked for again, and for how long at most (the server keeps one 30 minutes). */
const PICTURE_ASK_MS = 1_000
const PICTURE_WAIT_MS = 45_000

/**
 * The picture a look's ticket names (R80): asked for again each second while it is being drawn, for 45 seconds at
 * most. null until it comes, and for good when none will or the asking fails: the icon and name then stay (R78). The
 * picture is a blob: URL, let go of when the ticket changes or the page goes.
 */
function useSitePicture(ticket: string | null): string | null {
  const [shown, setShown] = useState<{ ticket: string; url: string } | null>(null)
  useEffect(() => {
    if (!ticket) return
    let alive = true
    let url: string | null = null
    const until = Date.now() + PICTURE_WAIT_MS
    void (async () => {
      while (alive && Date.now() < until) {
        let got: SitePicture
        try {
          got = await fetchSitePicture(ticket)
        } catch {
          return
        }
        if (!alive || got.state === 'none') return
        if (got.state === 'ready') {
          url = URL.createObjectURL(got.blob)
          setShown({ ticket, url })
          return
        }
        await new Promise((resolve) => setTimeout(resolve, PICTURE_ASK_MS))
      }
    })()
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [ticket])
  return shown && shown.ticket === ticket ? shown.url : null
}

/**
 * The right block (R65): only the site. Its icon and name stand there (R78), and the first screen of its home page
 * fades in over them once its ticket answers (R80), as the approved drawing has it: the page from its top, and the
 * site's address on a chip.
 */
function SiteBlock({ add }: { add: AddSite }) {
  const { look, target } = add
  const host =
    look.kind === 'answer' && look.answer.add !== 'invalid' ? look.answer.host : look.kind === 'failed' ? typedHost(look.typed) : null
  const ticket =
    look.kind === 'answer' && look.answer.add === 'ok' && look.answer.look.status === 'found' ? (look.answer.look.picture ?? null) : null
  const picture = useSitePicture(ticket)
  return (
    <section className={BLOCK} data-add-site-block="">
      <div className="relative flex items-center justify-center overflow-hidden border border-white/[0.08] bg-white/[0.02]" style={{ aspectRatio: '1280 / 720' }}>
        {host ? (
          <div key={host} className="flex min-w-0 max-w-full flex-col items-center gap-4 px-8 text-center" style={rise()} data-add-site-shown="">
            <SiteMark host={host} name={target?.name} size={64} glyph={36} />
            <div className="min-w-0 max-w-full">
              <p className="truncate text-xl font-semibold text-white">{target?.name ?? host}</p>
              {target && target.name !== host && <p className="mt-1 break-words text-sm text-neutral-400">{host}</p>}
            </div>
          </div>
        ) : (
          <p className="px-8 text-center text-sm text-neutral-500">
            {look.kind === 'looking' ? `Looking at ${look.typed}` : 'Your site shows here once Pulse has looked at it.'}
          </p>
        )}
        {host && picture && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- a blob: URL of a picture Pulse drew; next/image cannot take it */}
            <img
              src={picture}
              alt={`The home page of ${host}`}
              className="absolute inset-0 h-full w-full object-cover object-top"
              style={fade(420)}
              data-add-site-picture=""
            />
            <span
              className="absolute left-3 top-3 flex items-center gap-2 border border-white/[0.1] bg-black px-2.5 py-1.5 text-xs font-medium text-neutral-100"
              data-add-site-chip=""
            >
              <SiteFavicon domain={host} name={target?.name} size={14} />
              {host}
            </span>
          </>
        )}
      </div>
    </section>
  )
}

/**
 * The page. `handoff` is the site a sign-up could not add, with the reason (lib/setup/chosen-site.ts): the page then
 * says so above the field and asks for the person's site. `teamReady` is the name of a team just made on "Create a
 * team" (CreateTeam.tsx, R83): the page then says it is ready, above its title (R85).
 */
export function AddSitePage({ handoff = null, teamReady = null }: { handoff?: SiteHandoff | null; teamReady?: string | null }) {
  const add = useAddSite()
  const ready = !!add.target
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 py-8 sm:px-6" data-add-in-app="">
      <style>{FLOW_KEYFRAMES}</style>
      {teamReady && (
        <div className="mb-6 flex items-center gap-3" data-team-ready="">
          <TeamMark name={teamReady} />
          <p className="text-sm text-neutral-300">
            <span className="font-medium text-white">{teamReady}</span> is ready. Now add its first site.
          </p>
        </div>
      )}
      <h1 className="text-2xl font-semibold tracking-tight text-white">{handoff ? 'Add your site' : 'Add a site'}</h1>
      <p className="mt-1 text-sm text-neutral-400">Paste its address. Pulse takes a look at it before anything is added.</p>
      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section className={BLOCK} data-add-left="">
          {handoff && (
            <p className="mb-5 border-l-2 border-brand-orange pl-3 text-sm leading-relaxed text-neutral-300" data-from-signup="">
              {handoff.domain} was not added when you signed up. {handoff.message} Your account is ready. Add the site you want to count here.
            </p>
          )}
          <label htmlFor={FIELD_ID} className="mb-2 block text-sm font-medium text-white">
            Address
          </label>
          <AddressField add={add} />
          <div className="mt-4 space-y-4" data-add-answer="">
            <Answer add={add} />
          </div>
          <Facts add={add} />
          {add.error && (
            <p role="alert" className="mt-6 text-sm text-red-400" data-add-error="">
              {add.error}
            </p>
          )}
          <div className="mt-auto flex items-center justify-between gap-4 pt-6" data-add-foot="">
            <p className="text-xs text-neutral-500">{ready ? 'The next screen shows how the script gets on it.' : 'Nothing is added until you say so.'}</p>
            <Button
              onClick={add.create}
              disabled={!ready || add.adding}
              isLoading={add.adding}
              className="h-10 shrink-0 rounded-none px-5 text-sm font-semibold"
              data-add-button=""
            >
              {add.adding ? 'Adding' : 'Add site'}
            </Button>
          </div>
        </section>
        <SiteBlock add={add} />
      </div>
    </div>
  )
}
