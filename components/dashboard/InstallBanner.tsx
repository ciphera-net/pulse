'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useCan } from '@/lib/auth/permissions'
import { useFeature } from '@/lib/features'
import { useSites } from '@/lib/swr/sites'
import { useInstallStatus } from '@/lib/swr/dashboard'
import { useInstallCheck } from '@/lib/swr/install-check'
import { checkLimitLine, checkView } from '@/components/settings/pages/general/install-check'
import { CheckLineRow } from '@/components/settings/pages/general/CheckLineRow'
import { docsUrl } from '@/lib/docs'
import { SETUP_FLOW_FLAG, addScriptHref } from '@/components/setup-flow/flag'

// ---------------------------------------------------------------------------
// The dashboard's install-health banner (design round 24-08-2026, B1).
//
// WHY IT EXISTS: a dashboard with no numbers said the same sentence — "No
// visitors yet — share your site to get the first data point" — whether the
// script had never been installed, had stopped reporting a fortnight ago, or
// was working perfectly with no traffic in the selected range. Those are three
// different situations and only the third is what that sentence describes.
//
// WHY IT IS A BANNER AND NOT CHART COPY: install health is a fact about the
// SITE and stays true whatever range is picked; the chart's empty state is a
// fact about the RANGE and changes with the picker. Two facts, two places.
// The chart's own copy is deliberately left alone.
//
// WHERE THE DATA COMES FROM: the site's own install status, via
// `useInstallStatus(siteId, { poll: true })` — which polls every 4 s while the
// install is not yet active and drops to 60 s the moment it is.
//
// 🔴 IT USED TO READ `useSites()`, AND THEREFORE NEVER CLEARED ITSELF. That
// hook is the site switcher's list: nothing refreshes it while you sit on the
// dashboard, so somebody who pasted the snippet in another tab watched the
// charts and KPIs fill in around a banner still telling them to install it.
// The 4 s hook already existed and was used by the setup wizard — the one
// place where somebody is definitely watching for the first event. So is this.
//
// `useSites()` is still read, for the DOMAIN the copy names. The dashboard's
// own payload cannot be used for either: it is the same DTO served to
// anonymous share viewers and install status is deliberately stripped from it.
//
// Vocabulary is the fleet card's, verbatim, so the two surfaces say the same
// thing the same way.
//
// THE INSTALL CHECK FROM THE BANNER (option A, 02-12-2026; plan
// Pulse/docs/plans/01-12-2026-ask-29-recovery-install-check-score-watch.md §2),
// in beta behind `banner-install-check`. "Check installation" runs the same
// check as Settings → General → Tracking script (one SWR key, so a check
// started in either place shows in both), and its four steps open under the
// banner's row. On No recent events it takes the place of "Check the snippet
// →"; on Waiting for the first event, "Set up →" stays first, since a site
// without the script needs setup before any check. A passed check does not
// clear the banner: the test visit never reaches the numbers, so it says new
// visits show as they arrive. Flag off, or nobody who can edit the site: the
// banner is exactly what it was.
// ---------------------------------------------------------------------------

const DOCS_HREF = docsUrl('script-installation')
const TROUBLESHOOTING_HREF = docsUrl('troubleshooting')

export default function InstallBanner({ siteId }: { siteId: string }) {
  const { sites } = useSites()
  const canEdit = useCan('sites.edit')
  const site = sites.find((s) => s.id === siteId)
  const { data: live } = useInstallStatus(siteId, { poll: true })
  // * The live reading wins; the list is the fallback for the first frame,
  // * before the poll has answered. Neither may be invented — an unknown
  // * status renders nothing at all (below).
  const status = live?.install_status ?? site?.install_status
  const shown = !!status && status !== 'active'

  // The check is offered only with the beta on, and only to people who can start it (the POST needs sites.edit).
  const withCheck = useFeature('banner-install-check') === true && canEdit
  // With the setup flow's beta, "Set up" opens the site's dashboard, which is the setup until the first visit (R156).
  const setupFlow = useFeature(SETUP_FLOW_FLAG) === true
  const { check, run, starting, checking, limit } = useInstallCheck(siteId, withCheck && shown)
  // Past the site's limit (R294) the action waits and one line says when it can run again; the latest check stays.
  const limitLine = limit === null ? null : checkLimitLine(limit)
  // The steps open when the check is asked for here, or when one is seen running (started here or on Settings), and
  // stay open after it ends. Set during render, React's pattern for state that follows what a hook reports.
  const [opened, setOpened] = useState(false)
  if (check?.status === 'running' && !opened) setOpened(true)

  // Unknown or healthy — say nothing. Absence of a banner is the good state.
  if (!shown) return null

  const neverInstalled = status === 'never_installed'
  const domain = site?.domain ?? 'this site'
  const words = (
    <div className="flex min-w-0 flex-1 items-start gap-2.5">
      <span
        aria-hidden="true"
        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
      />
      <div className="min-w-0">
        <p className="text-sm font-medium text-neutral-100">
          {neverInstalled ? 'Waiting for the first event' : 'No recent events'}
        </p>
        <p className="mt-0.5 text-xs text-neutral-400">
          {neverInstalled
            ? `Install the tracking script on ${domain} to start collecting privacy-friendly analytics.`
            : `${site?.domain ?? 'This site'} has not reported in a while, so these numbers stop where the events did.`}
        </p>
      </div>
    </div>
  )
  const toSetup = neverInstalled && setupFlow
  const setUp = (
    <Link
      href={toSetup ? addScriptHref(siteId) : '/settings/site/general'}
      onClick={toSetup ? undefined : () => sessionStorage.setItem('pulse_active_site', siteId)}
      className="text-brand-ink transition-colors duration-fast ease-apple hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
    >
      {neverInstalled ? 'Set up →' : 'Check the snippet →'}
    </Link>
  )
  const docs = (
    <Link
      href={neverInstalled ? DOCS_HREF : TROUBLESHOOTING_HREF}
      target="_blank"
      rel="noreferrer"
      className="text-neutral-300 transition-colors duration-fast ease-apple hover:text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange"
    >
      {neverInstalled ? 'Read the docs' : 'Troubleshooting guide'}
    </Link>
  )

  if (!withCheck) {
    return (
      <div className="mb-4 flex flex-col gap-3 rounded-none border border-neutral-800 px-4 py-3 sm:flex-row sm:items-center">
        {words}
        <div className="flex shrink-0 items-center gap-4 text-xs font-medium">
          {canEdit && setUp}
          {docs}
        </div>
      </div>
    )
  }

  // While the start request is on its way the steps already show as running, so the press answers at once.
  const view = checkView(starting && check?.status !== 'running' ? { status: 'running' } : check, domain, undefined, 'banner')
  // The check's own action: second to "Set up →" before the first event, first otherwise (the round's shared change).
  const held = checking || limitLine !== null
  const checkAction = (
    <button
      type="button"
      disabled={held}
      onClick={() => { setOpened(true); void run() }}
      className={
        held
          ? 'text-neutral-400'
          : `${neverInstalled ? 'text-neutral-300 hover:text-white' : 'text-brand-ink'} transition-colors duration-fast ease-apple hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange`
      }
    >
      {checking ? 'Checking…' : opened && check && check.status !== 'none' ? 'Check again' : 'Check installation'}
    </button>
  )
  return (
    <div className="mb-4 rounded-none border border-neutral-800 px-4 py-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {words}
        <div className="flex shrink-0 items-center gap-4 text-xs font-medium">
          {neverInstalled ? (
            <>
              {setUp}
              {checkAction}
            </>
          ) : (
            <>
              {checkAction}
              {docs}
            </>
          )}
        </div>
      </div>
      {opened && (view || limitLine) && (
        <div data-install-check="" className="mt-3 border-t border-neutral-800 pt-3 pl-4">
          {limitLine && (
            <p className="text-xs text-muted-foreground" data-check-limit="">
              {limitLine}
            </p>
          )}
          {view && <p className="text-xs text-muted-foreground">{view.head}</p>}
          {view && view.lines.length > 0 && (
            <div>
              {view.lines.map((line) => (
                <CheckLineRow key={line.key} line={line} siteId={siteId} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
