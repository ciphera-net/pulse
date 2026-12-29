'use client'

import { useState, useCallback, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import dynamic from 'next/dynamic'
import { AppLink } from '@/components/AppLink'
import { usePathname, useRouter } from 'next/navigation'
import { PlusIcon, LayoutDashboardIcon, PathIcon, FunnelIcon, SearchIcon, CloudUploadIcon, HeartbeatIcon, SettingsIcon, UserMenu } from '@ciphera-net/facet'
import { Avatar, personAvatarSeed } from '@ciphera-net/facet-avatar'
import { StarFour as StarFourIcon } from '@phosphor-icons/react'
import { formatUpdatedLabel } from '@/lib/utils/format'
import { useFunnelDetail, useSite } from '@/lib/swr/dashboard'
import { usePublicSiteIdentity } from '@/lib/swr/public-site-identity'
import { useAuth } from '@/lib/auth/context'
import { UnnamedSession } from '@/components/account/UnnamedSession'
import OnboardingChip from '@/components/onboarding/OnboardingChip'
import WhatsNewButton from '@/components/whats-new/WhatsNewButton'
import { useUserMenuTeamProps } from '@/components/dashboard/userMenuTeam'
import { pageFor } from '@/components/settings/nav'
import {
  CaretDown, CaretRight, SidebarSimple, Gauge as GaugeIcon, Plugs as PlugsIcon, Tag as TagIcon, Globe as GlobeIcon,
  EnvelopeSimple,
} from '@phosphor-icons/react'
import { DURATION_FAST, EASE_APPLE } from '@/lib/motion'
import { arrivingByRise } from '@/lib/dashboard-rise'
import { EmptyState } from '@/components/ui/EmptyState'
import { SidebarProvider, useSidebar } from '@/lib/sidebar-context'
import { LiveIndicatorProvider, useLiveIndicator } from '@/lib/live-indicator-context'
import { useSites } from '@/lib/swr/sites'
import { usePreloadImages } from '@/lib/hooks/usePreloadImages'
import { canHaveFavicon, siteFaviconUrl } from '@/lib/utils/favicon'
import { SiteFavicon } from '@/components/sites/SiteFavicon'
import ContentHeader from './ContentHeader'
import { ShortcutHandler } from '@/components/keyboard/ShortcutHandler'
import { ShortcutsOverlay } from '@/components/keyboard/ShortcutsOverlay'
import { CommandPalette } from '@/components/command/CommandPalette'
import ThemeMenuSwitch from '@/components/theme/ThemeMenuSwitch'
import { TryPulseFreeButton } from '@/components/public/chrome'
import { resolvePublicRoute } from '@/components/public/routes'
import { navItemForPage } from './siteNav'
import { postEmbedReady } from '@/lib/scope/embed'
import { scopeHref, useOptionalSiteScope, type SiteScope } from '@/lib/scope/SiteScope'

type PageMeta = {
  title: string
  icon: React.ComponentType<{ className?: string }>
  parent?: { title: string; icon: React.ComponentType<{ className?: string }>; href: string }
}

const PAGE_META: Record<string, PageMeta> = {
  '':         { title: 'Dashboard',     icon: LayoutDashboardIcon },
  journeys:   { title: 'Journeys',      icon: PathIcon },
  funnels:    { title: 'Funnels',       icon: FunnelIcon },
  search:     { title: 'Search',        icon: SearchIcon },
  analyst:    { title: 'Analyst',       icon: StarFourIcon },
  cdn:        { title: 'CDN',           icon: CloudUploadIcon },
  uptime:     { title: 'Uptime',        icon: HeartbeatIcon },
  pagespeed:  { title: 'Performance',     icon: GaugeIcon },
  settings:   { title: 'Site Settings', icon: SettingsIcon },
}

function usePageMeta(): PageMeta {
  const pathname = usePathname()
  const siteMatch = pathname.match(/^\/sites\/([^/]+)\/?(.*)$/)
  const siteId = siteMatch?.[1] ?? ''
  const rest = (siteMatch?.[2] ?? '').split('/')
  const segment = rest[0] ?? ''
  // * Funnel detail: the [funnelId] crumb shows the funnel's name (SWR dedupes
  // * with the detail page's own fetch), with Funnels as a linked parent.
  const funnelId = segment === 'funnels' && rest[1] && rest[1] !== 'new' ? rest[1] : ''
  const { data: funnel } = useFunnelDetail(siteId, funnelId)
  if (funnelId) {
    return {
      title: funnel?.name ?? 'Funnel',
      icon: FunnelIcon,
      parent: { title: 'Funnels', icon: FunnelIcon, href: `/sites/${siteId}/funnels` },
    }
  }
  return PAGE_META[segment] ?? { title: segment ? segment.charAt(0).toUpperCase() + segment.slice(1) : 'Dashboard', icon: LayoutDashboardIcon }
}

const HOME_PAGE_META: Record<string, PageMeta> = {
  '':            { title: 'Your Sites',    icon: GlobeIcon },
  integrations:  { title: 'Integrations',  icon: PlugsIcon },
  pricing:       { title: 'Pricing',       icon: TagIcon },
}

function useHomePageMeta(): PageMeta {
  const pathname = usePathname()

  if (pathname.startsWith('/settings')) {
    // The page's name and icon are the settings registry's (nav.ts), the same the rail and the page header read, so
    // the three never disagree. A route the registry does not know (or `/settings` itself, which redirects) is one
    // "Settings" crumb; adding the "Settings" parent there would double it.
    const page = pageFor(pathname)
    if (!page) {
      return { title: 'Settings', icon: SettingsIcon }
    }
    return {
      title: page.label,
      icon: page.icon,
      parent: { title: 'Settings', icon: SettingsIcon, href: '/settings' },
    }
  }

  const segment = pathname.split('/').filter(Boolean)[0] ?? ''
  // The page at /sites is called what its heading says, Your Sites (24-11-2026; it read Sites).
  if (segment === 'sites') return HOME_PAGE_META['']
  return HOME_PAGE_META[segment] ?? { title: segment ? segment.charAt(0).toUpperCase() + segment.slice(1) : 'Your Sites', icon: GlobeIcon }
}

/**
 * Whether the Your Sites crumb leaves a site's trail: a team with ONE site never sees that page (it opens the site's
 * dashboard, R124), so the crumb would lead back to where the person is. Pure.
 */
export function hidesYourSitesCrumb(siteCount: number): boolean {
  return siteCount === 1
}

/**
 * The key of the page-enter wrapper. It re-mounts (and replays the 500ms
 * fade-and-rise) on every pathname change, which is right between products
 * and wrong inside settings: there the rail and header persist across tabs,
 * so re-running it dimmed the whole area, rail included, on every tab click
 * while nothing happened to the part that changed (round two, M2, measured
 * 17-09-2026). Settings share one key; the shell animates its own column.
 */
export function pageWrapperKey(pathname: string): string {
  return pathname === '/settings' || pathname.startsWith('/settings/') ? '/settings' : pathname
}

/**
 * The page wrapper's classes. A page that arrives by the setup screen's rise (lib/dashboard-rise.ts) is already
 * moving as a whole picture, so its own fade-and-rise is left out that once: two motions at once otherwise. Pure.
 */
export function pageWrapperClass(arrivedByRise: boolean): string {
  return arrivedByRise ? 'pt-4' : 'animate-in fade-in slide-in-from-bottom-4 pt-4'
}

// Load sidebar only on the client — prevents SSR flash
const Sidebar = dynamic(() => import('./Sidebar'), {
  ssr: false,
  loading: () => (
    <div
      className="hidden md:block shrink-0 bg-transparent overflow-hidden relative"
      style={{ width: 64 }}
    >
      <div className="absolute inset-0 bg-gradient-to-r from-transparent via-neutral-800/10 to-transparent animate-shimmer" />
    </div>
  ),
})

// ─── Breadcrumb Site Picker ────────────────────────────────

function BreadcrumbSitePicker({ currentSiteId, currentSiteName }: { currentSiteId: string; currentSiteName: string }) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const { sites } = useSites()
  // The picker opened with no favicons and filled in 180 ms later (measured 14-11-2026): each one was only asked
  // for once its row existed. Asked for here, when the list of sites is known.
  usePreloadImages(sites.map((site) => (canHaveFavicon(site.domain) ? siteFaviconUrl(site.domain, 20) : null)))
  const ref = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [fixedPos, setFixedPos] = useState<{ left: number; top: number } | null>(null)
  const pathname = usePathname()
  const router = useRouter()

  const updatePosition = useCallback(() => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect()
      let top = rect.bottom + 4
      if (panelRef.current) {
        const maxTop = window.innerHeight - panelRef.current.offsetHeight - 8
        top = Math.min(top, Math.max(8, maxTop))
      }
      setFixedPos({ left: rect.left, top })
    }
  }, [])

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        ref.current && !ref.current.contains(target) &&
        (!panelRef.current || !panelRef.current.contains(target))
      ) {
        if (open) { setOpen(false); setSearch('') }
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  useEffect(() => {
    if (open) {
      updatePosition()
      requestAnimationFrame(() => updatePosition())
    }
  }, [open, updatePosition])

  const closePicker = () => { setOpen(false); setSearch('') }

  const switchSite = (id: string) => {
    router.push(`/sites/${id}${pathname.replace(/^\/sites\/[^/]+/, '')}`)
    closePicker()
  }

  const filtered = sites.filter(
    (s) => s.name.toLowerCase().includes(search.toLowerCase()) || s.domain.toLowerCase().includes(search.toLowerCase())
  )

  const currentSite = sites.find((s) => s.id === currentSiteId)

  // * Display-only breadcrumb for the session takeover: the site the person was
  // * last viewing, by domain, so a dead session can honestly say "you were
  // * viewing X" after every in-memory trace of the site is gone.
  useEffect(() => {
    if (currentSite?.domain) {
      try {
        localStorage.setItem('pulse_last_site_label', currentSite.domain)
      } catch {
        // * Storage unavailable — the takeover falls back to generic copy.
      }
    }
  }, [currentSite?.domain])

  const dropdown = (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panelRef}
          initial={{ opacity: 0, y: 10, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.95 }}
          transition={{ duration: DURATION_FAST, ease: EASE_APPLE }}
          className="fixed z-50 w-[240px] glass-panel border border-white/[0.08] rounded-none shadow-lg overflow-hidden origin-top-left"
          style={fixedPos ? { left: fixedPos.left, top: fixedPos.top } : undefined}
        >
          <div className="p-2">
            <input
              type="text"
              placeholder="Search sites..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') closePicker() }}
              className="w-full px-3 py-1.5 text-sm bg-white/[0.04] border border-neutral-800 rounded-none outline-none focus:ring-2 focus:ring-brand-orange/40 text-white placeholder:text-neutral-400"
              autoFocus
            />
          </div>
          <div className="max-h-64 overflow-y-auto" data-menu-list="">
            {filtered.map((site) => (
              <button
                key={site.id}
                onClick={() => switchSite(site.id)}
                className={`w-full flex items-center gap-2.5 px-4 py-2 text-sm text-left ${
                  site.id === currentSiteId
                    ? 'bg-brand-orange/10 text-brand-ink font-medium'
                    : 'text-neutral-300 hover:bg-white/[0.06]'
                }`}
              >
                <SiteFavicon
                  domain={site.domain}
                  name={site.name}
                  size={20}
                  className="w-5 h-5 rounded-none object-contain shrink-0"
                />
                <span className="flex flex-col min-w-0">
                  <span className="truncate" translate="no">{site.name}</span>
                  <span className="text-xs text-neutral-400 truncate" translate="no">{site.domain}</span>
                </span>
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="text-sm text-neutral-500 text-center py-4">No sites match your search</p>
            )}
          </div>
          {/* A row like the sites over it: its highlight runs the picker's width and down to its edge. In a
              padded box of its own (`p-2`) the highlight floated inside the box, a strip of ground on every side. */}
          <div className="border-t border-neutral-800/60" data-menu-list="">
            <AppLink href="/sites/new" onClick={() => closePicker()} className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-brand-ink hover:bg-white/[0.06] rounded-none">
              <PlusIcon className="w-4 h-4" />
              Add new site
            </AppLink>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )

  return (
    <div className="relative" ref={ref}>
      <button
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        data-site-switcher=""
        className="inline-flex items-center gap-2 text-neutral-500 hover:text-neutral-300 transition-colors max-w-[180px] cursor-pointer ease-apple"
      >
        {currentSite?.domain && (
          <SiteFavicon
            domain={currentSite.domain}
            name={currentSiteName}
            size={14}
            className="w-3.5 h-3.5 rounded-none object-contain shrink-0"
          />
        )}
        <span className="truncate" translate="no">{currentSiteName}</span>
        <CaretDown className="w-3 h-3 shrink-0 translate-y-px" />
      </button>
      {typeof document !== 'undefined' ? createPortal(dropdown, document.body) : dropdown}
    </div>
  )
}

// ─── Glass Top Bar ─────────────────────────────────────────

function UpdatedAgo({ lastUpdatedAt }: { lastUpdatedAt: number }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  return <>{formatUpdatedLabel(lastUpdatedAt)}</>
}

/** The green dot and "Updated Ns ago": the member's top bar and the public one say it the same way. */
function UpdatedIndicator({ lastUpdatedAt }: { lastUpdatedAt: number }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-neutral-500 shrink-0 mr-2">
      <span className="relative flex h-1.5 w-1.5">
        <span className="animate-pulse absolute inline-flex h-full w-full rounded-full bg-green-500 opacity-75" />
        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-500" />
      </span>
      <UpdatedAgo lastUpdatedAt={lastUpdatedAt} />
    </div>
  )
}

function GlassTopBar({ siteId }: { siteId: string | null }) {
  const { collapsed, toggle } = useSidebar()
  const { lastUpdatedAt } = useLiveIndicator()
  // * The site's name, from the SAME SWR key the site layout and the page read
  // * (one request between them). It used to be a raw getSite() in an effect keyed
  // * on siteId, which swallowed its error and never ran again for the same id —
  // * so after an in-place team switch (PULSE-87) the name could never arrive.
  // * SWR re-fetches it with every other mounted key when the team changes.
  const { data: siteForName } = useSite(siteId ?? '')
  const siteName = siteForName?.name ?? null
  const auth = useAuth()
  const router = useRouter()
  const teamMenuProps = useUserMenuTeamProps()

  const pageMeta = usePageMeta()
  const homeMeta = useHomePageMeta()
  // SWR-cached and deduped with the Sidebar's own useSites(): no extra request.
  const { sites: teamSites } = useSites()
  const hideYourSites = hidesYourSitesCrumb(teamSites.length)
  const currentMeta = siteId ? pageMeta : homeMeta
  const PageIcon = currentMeta.icon

  return (
    <div className="hidden md:flex items-center justify-between shrink-0 px-3 pt-1.5 pb-1">
      {/* Left: collapse toggle + breadcrumbs */}
      <div className="flex items-center gap-1.5">
        <button
          onClick={toggle}
          className="w-9 h-9 flex items-center justify-center text-neutral-400 hover:text-white rounded-none hover:bg-white/[0.06] transition-colors ease-apple"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <SidebarSimple className="size-5" weight={collapsed ? 'regular' : 'fill'} />
        </button>
        <nav className="flex items-center gap-1 text-sm font-medium">
          {/*
            The product crumb. This was an app switcher until 04-09-2026; its
            menu had shrunk to a single reachable destination (Help), which the
            sidebar already links — and to Ciphera ID, whose /settings and
            /account both 404 since the 02-09 decommission left that host
            serving auth ceremonies only.

            It stays a crumb rather than disappearing because warden-frontend's
            Shell.tsx adopted this exact device from Pulse, noting that without
            it "nothing on screen said which Ciphera tool you were looking at".
            Deleting it would reintroduce that in the app the pattern came from.
            Non-interactive: there is nowhere else to switch to.
          */}
          <span className="inline-flex items-center gap-1 text-neutral-500">Pulse</span>
          {/* With the Your Sites crumb gone, nothing follows "Pulse" until the site's name arrives: no trailing caret. */}
          {!(siteId && hideYourSites && !siteName) && <CaretRight className="w-3 h-3 text-neutral-600" />}
          {siteId ? (
            <>
              {/* "Your Sites" does not depend on the site: while the name loads, and
                  for a site this session cannot read (PULSE-87), the trail ends here
                  instead of trailing off after "Pulse ›". */}
              {!hideYourSites && (
                <AppLink href="/" className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-300 transition-colors ease-apple">
                  <GlobeIcon className="w-3.5 h-3.5" />
                  Your Sites
                </AppLink>
              )}
              {siteName ? (
              <>
                {!hideYourSites && <CaretRight className="w-3 h-3 text-neutral-600" />}
                <BreadcrumbSitePicker currentSiteId={siteId} currentSiteName={siteName} />
                <CaretRight className="w-3 h-3 text-neutral-600" />
                {currentMeta.parent && (
                  <>
                    <AppLink href={currentMeta.parent.href} className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-300 transition-colors ease-apple">
                      <currentMeta.parent.icon className="w-3.5 h-3.5" />
                      {currentMeta.parent.title}
                    </AppLink>
                    <CaretRight className="w-3 h-3 text-neutral-600" />
                  </>
                )}
                <span className="inline-flex items-center gap-1 text-neutral-400">
                  <PageIcon className="w-3.5 h-3.5" />
                  {currentMeta.title}
                </span>
              </>
              ) : null}
            </>
          ) : currentMeta.parent ? (
            <>
              <AppLink href={currentMeta.parent.href} className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-300 transition-colors ease-apple">
                <currentMeta.parent.icon className="w-3.5 h-3.5" />
                {currentMeta.parent.title}
              </AppLink>
              <CaretRight className="w-3 h-3 text-neutral-600" />
              <span className="inline-flex items-center gap-1 text-neutral-400">
                <PageIcon className="w-3.5 h-3.5" />
                {currentMeta.title}
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 text-neutral-400">
              <PageIcon className="w-3.5 h-3.5" />
              {currentMeta.title}
            </span>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-1">
        {siteId && lastUpdatedAt != null && <UpdatedIndicator lastUpdatedAt={lastUpdatedAt} />}
        <WhatsNewButton />
        <OnboardingChip />
        <UserMenu
          auth={auth}
          // 🔴 ONLY WHEN WE KNOW. Passing this while the vault read is still in
          // flight would flash it before the real name arrives — 'unknown' is
          // not 'locked', which is the whole reason VaultState has three values.
          unidentifiedLabel={auth.vaultState === 'locked' ? <UnnamedSession /> : undefined}
          // The person's generated avatar (PUL-21): their stored seed, else the user id.
          avatar={auth.user ? <Avatar seed={personAvatarSeed({ userId: auth.user.id, avatarSeed: auth.user.avatar_seed })} size={28} /> : undefined}
          LinkComponent={AppLink}
          // The container props (switcher or "Invite people", team labels,
          // team settings) come from the team-state signal (PULSE-59).
          {...teamMenuProps}
          allowPersonalOrganization={false}
          onOpenSettings={() => router.push('/settings/account/profile')}
          // Theme switch (PULSE-31, pick M1): endItems so a click changes
          // the theme without the menu closing under the pointer.
          endItems={<ThemeMenuSwitch />}
          compact
          anchor="bottom"
        />
      </div>
    </div>
  )
}

// ─── Public top bar (/demo, /share/<id>) ───────────────────

/**
 * The breadcrumb's page, under a public scope: read from the path below the scope's base,
 * named and drawn by the same navigation item the sidebar lists it with. null for an address
 * that is no page (the not-shared state), which then has no crumb of its own.
 */
function usePublicPageMeta(scope: SiteScope): PageMeta | null {
  const pathname = usePathname()
  const below = pathname.startsWith(scope.basePath) ? pathname.slice(scope.basePath.length) : ''
  const route = resolvePublicRoute(below.split('/').filter(Boolean))
  // * The funnel's name, as the member crumb shows it: the same SWR key as the page's own read.
  const funnelId = route?.page === 'funnels' ? (route.funnelId ?? '') : ''
  const { data: funnel } = useFunnelDetail(scope.siteId, funnelId)
  if (!route) return null
  // * A page the scope does not share shows the not-shared state, so it has no crumb either (and no parent link
  // * to a page that is not shared).
  if (!scope.pages.includes(route.page)) return null

  const item = navItemForPage(route.page)
  if (funnelId) {
    return {
      title: funnel?.name ?? 'Funnel',
      icon: item.icon,
      parent: { title: item.label, icon: item.icon, href: scopeHref(scope, 'funnels') },
    }
  }
  return { title: item.label, icon: item.icon }
}

/**
 * The top bar of a public page (PUL-34): the member bar's grammar without the account.
 * Collapse toggle, then Pulse › site › page, then on the right when the page last refreshed
 * and, on the demo only, the sample-data label and the way into the product. No site
 * switcher, "Your Sites", notifications, onboarding or user menu: none of them has anything
 * to show an anonymous reader, and several would open member routes.
 */
function PublicTopBar({ scope }: { scope: SiteScope }) {
  const { collapsed, toggle } = useSidebar()
  const { lastUpdatedAt } = useLiveIndicator()
  // * The site's name: the demo's site record, or on a share link the dashboard read's own (usePublicSiteIdentity).
  const site = usePublicSiteIdentity(scope.siteId)
  const meta = usePublicPageMeta(scope)
  const PageIcon = meta?.icon

  return (
    <div className="hidden md:flex items-center justify-between shrink-0 px-3 pt-1.5 pb-1">
      <div className="flex items-center gap-1.5">
        <button
          onClick={toggle}
          className="w-9 h-9 flex items-center justify-center text-neutral-400 hover:text-white rounded-none hover:bg-white/[0.06] transition-colors ease-apple"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <SidebarSimple className="size-5" weight={collapsed ? 'regular' : 'fill'} />
        </button>
        <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm font-medium">
          <span className="inline-flex items-center gap-1 text-neutral-500">Pulse</span>
          {site?.name && (
            <>
              <CaretRight className="w-3 h-3 text-neutral-600" />
              <span className="inline-flex max-w-[180px] items-center gap-2 text-neutral-500">
                {site.domain && (
                  <SiteFavicon
                    domain={site.domain}
                    name={site.name}
                    size={14}
                    className="w-3.5 h-3.5 rounded-none object-contain shrink-0"
                  />
                )}
                <span className="truncate" translate="no">{site.name}</span>
              </span>
            </>
          )}
          {meta && PageIcon && (
            <>
              <CaretRight className="w-3 h-3 text-neutral-600" />
              {meta.parent && (
                <>
                  <AppLink href={meta.parent.href} className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-300 transition-colors ease-apple">
                    <meta.parent.icon className="w-3.5 h-3.5" />
                    {meta.parent.title}
                  </AppLink>
                  <CaretRight className="w-3 h-3 text-neutral-600" />
                </>
              )}
              <span className="inline-flex items-center gap-1 text-neutral-400">
                <PageIcon className="w-3.5 h-3.5" />
                {meta.title}
              </span>
            </>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-3">
        {lastUpdatedAt != null && <UpdatedIndicator lastUpdatedAt={lastUpdatedAt} />}
        {scope.demo && <TryPulseFreeButton />}
      </div>
    </div>
  )
}

/**
 * Tells the page that frames the demo (the marketing home page's hero) that this page has
 * drawn real numbers, once: the dashboard marks the live indicator when its first read
 * lands. Until the hero hears it, it keeps its capture on screen, so a frame that is slow,
 * blocked or failing is never seen. Outside a frame it does nothing (lib/scope/embed.ts).
 *
 * Two steps after the data: the frame has painted before the message can reach the parent.
 */
function PublicEmbedReady() {
  const drawn = useLiveIndicator().lastUpdatedAt != null
  useEffect(() => {
    if (!drawn) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(postEmbedReady, 0)
    })
    return () => {
      cancelAnimationFrame(frame)
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [drawn])
  return null
}

export default function DashboardShell({
  siteId,
  children,
}: {
  siteId: string | null
  children: React.ReactNode
}) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const pathname = usePathname()
  const closeMobile = useCallback(() => setMobileOpen(false), [])
  const openMobile = useCallback(() => setMobileOpen(true), [])
  // The page this shell first drew, when it arrived by the setup screen's rise: its entrance is skipped, once. Any
  // move after it plays the entrance as before (state set while rendering, so the next path clears it).
  const [riseKey, setRiseKey] = useState<string | null>(() => (arrivingByRise() ? pageWrapperKey(pathname) : null))
  if (riseKey !== null && riseKey !== pageWrapperKey(pathname)) setRiseKey(null)

  // `siteId` is now also set on /settings/site/*, where it keeps the SIDEBAR in
  // site mode. Nothing ELSE may follow it there: those routes are still a
  // settings screen, with the Settings › <Tab> breadcrumb from useHomePageMeta,
  // no site picker, no site name, no Live dot — and no site fetch for a
  // site whose page you are not on.
  //
  // ⚠️ The command palette belongs on that list too, and is the easy one to
  // miss: a truthy currentSiteId is the ENTIRE gate on its "Pages" group, so
  // handing it the rail's site would open ⌘K on a settings tab offering site
  // pages that were never reachable from there. Hence one value for everything
  // speaking for the CURRENT PAGE,
  // while `siteId` stays the rail's.
  const onSitePage = pathname.startsWith('/sites/')
  const pageSiteId = onSitePage ? siteId : null

  // * Under a public scope (/demo, /share/<id>, PUL-34) this is the same shell with the
  // * account taken out. The palette, the shortcuts and their overlay are not mounted at
  // * all: every destination they offer is a member route, and `g` + a letter reads the
  // * site from the route's `id`, which on /share/<id> would build a /sites/<id> link.
  const scope = useOptionalSiteScope()
  const publicScope = scope?.mode === 'public' ? scope : null

  return (
    <SidebarProvider>
      <LiveIndicatorProvider>
      {publicScope ? (
        <PublicEmbedReady />
      ) : (
        <>
          <ShortcutHandler
            onShowOverlay={() => setShortcutsOpen(true)}
            onOpenPalette={() => setPaletteOpen(true)}
          />
          <ShortcutsOverlay open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
          <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} currentSiteId={pageSiteId ?? undefined} />
        </>
      )}
      {/* h-[100dvh], not h-screen: on mobile Safari/Chrome `100vh` is the
          LARGEST viewport (toolbars retracted), so a h-screen app shell puts its
          bottom edge permanently underneath the browser chrome — the last row of
          any page is unreachable. `dvh` tracks the visible viewport. On desktop
          dvh === vh, so this is a no-op there. */}
      <div className="flex h-[100dvh] overflow-hidden bg-neutral-950">
        <Sidebar
          siteId={siteId}
          mobileOpen={mobileOpen}
          onMobileClose={closeMobile}
          onMobileOpen={openMobile}
          onOpenPalette={() => setPaletteOpen(true)}
        />
        <div className="flex-1 flex flex-col min-w-0">
          {/* Glass top bar — above content only, collapse icon reaches back into sidebar column */}
          {publicScope ? <PublicTopBar scope={publicScope} /> : <GlassTopBar siteId={pageSiteId} />}
          {/* Content panel — elevated: inset top highlight + outer shadow for perceived depth.
              The mr-3/mb-3 gutter is a DESKTOP inset: it balances the sidebar
              column on the left. Below md there is no sidebar, so the same
              margins made the panel visibly lopsided (flush left, 12px gap
              right) and ate horizontal space the phone cannot spare — hence
              md: only. */}
          <div
            className="flex-1 flex flex-col min-w-0 md:mr-3 md:mb-3 rounded-none bg-neutral-950 border border-neutral-800 overflow-hidden relative"
          >
            <ContentHeader onMobileMenuOpen={openMobile} siteId={pageSiteId} />
            <main
              id="main-content"
              tabIndex={-1}
              className="relative flex-1 overflow-y-auto overflow-x-hidden"
            >
              {/* * Top spacing lives INSIDE the scrolled content, never as padding on
               * the scroll container — sticky children pin below a scroller's
               * padding while content scrolls visibly through it (the settings
               * header floated 16px down with rows showing above it). */}
              <div
                key={pageWrapperKey(pathname)}
                className={pageWrapperClass(riseKey === pageWrapperKey(pathname))}
                style={{ animationDuration: '500ms', animationTimingFunction: 'var(--ease-apple)' }}
              >
                {children}
              </div>
            </main>
          </div>
        </div>
      </div>
      </LiveIndicatorProvider>
    </SidebarProvider>
  )
}
