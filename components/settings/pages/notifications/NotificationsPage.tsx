'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button, Toggle, toast } from '@ciphera-net/facet'
import { EnvelopeSimple, WarningCircle } from '@phosphor-icons/react'
import { useAuth } from '@/lib/auth/context'
import { useTeamState } from '@/lib/hooks/useTeamState'
import { useFeature } from '@/lib/features'
import { useSites } from '@/lib/swr/sites'
import {
  getPrefsDocument,
  updatePrefs,
  type CategoryPreferenceDoc,
  type PreferencesDocument,
} from '@/lib/api/notifications-preferences'
import { NOTIFICATION_CATEGORIES } from '@/lib/notifications/categories'
import { KitPage, KitRow, KitRows, KitSection } from '@/components/settings/kit/Kit'
import SettingsLoadingState from '@/components/settings/SettingsLoadingState'
import { SignInEmails } from './SignInEmails'
import { ReportsRow } from './edition'
import { EmptyState } from '@/components/ui/EmptyState'
import { docsUrl } from '@/lib/docs'

/**
 * Settings → Notifications (settings overhaul P11, PUL-42): every email switch on a page of its own (R41), only the
 * person's own (R42), grouped by sender (R43): Pulse's email groups, then the sign-in emails Ciphera ID sends, then
 * where the team's two emails are set (Reports and invoices). Drawn with the kit in the copy deck's words (§12.7,
 * §13); approved drawing: the mock branch's NotificationsMock, options G and I. Keeps today's route, which the
 * "Change preferences" link in every Pulse email opens.
 *
 * Every switch acts at once, as before: there is no draft and no save bar.
 *
 * Pulse's groups render the registry's truth, never enforce it:
 * - A group that cannot be suppressed (registry `suppressible`) says "Always on" and has no switch. Iris's trigger is
 *   the enforcement; the words read the same column the trigger reads.
 * - Display names come from the wire; the captions are this page's own words, keyed by the immutable category id.
 * - A write sends ONE boolean for ONE group and adopts the server's re-read document, never an optimistic guess.
 */

// Copy deck §12.7, and §13.3 for the three emails added on 07-11-2026: a role change (Team), a dashboard shared by link
// (Security) and a goal's first conversion (Site activity).
const CAPTIONS: Record<string, string> = {
  billing: "Renewals, plan changes and event use. Invoices, failed payments and refunds go to the team's owner.",
  security: 'A new API key, or a dashboard shared by link, in your team.',
  // The Account emails, always on: the inactive-team emails (13-11-2026, options round A) and the data-deletion notice
  // (28-11-2026, ruled with round 23).
  account: "A notice 30 days before a site's oldest visits are first deleted, two warnings 30 and 7 days before an inactive team is deleted, and the email that confirms the deletion.",
  uptime: 'A monitored site going down or coming back, a certificate about to expire, and a tracking script that goes quiet.',
  // The scheduled report email is in this group, so its line names growth reports (§13.2, found while drawing 1).
  site: "Performance scores that drop or recover, pages losing visits, a named event's first conversion, finished imports and growth reports.",
  // Sent to the member whose role changed, and to nobody else (pulse-backend announceRoleChange).
  team: 'A change to your role in the team.',
  system: 'Announcements and scheduled maintenance from Ciphera.',
  lifecycle: 'Reminders while a site has no visits, the note when the first visit arrives, and a note if your team goes quiet.',
  summary: "Every Monday: last week's visitors, top pages and top sources for each site that had visits.",
  summary_monthly: "On the 1st of each month: last month's visitors, top pages and top sources for each site that had visits.",
  summary_yearly: "On 1 January: last year's visitors, top pages and top sources for each site that had visits.",
  // Copy round 24, C24-1 A (29-11-2026): the weekly row's wording for the day before.
  summary_daily: "Every morning: yesterday's visitors, top pages and top sources for each site that had visits.",
}

// A team with one site reads these instead (ask 18, 29-11-2026: most teams have one site, and "each site" read as if
// written for somebody else). The demo site does not count. Several sites, or a list not known yet, keep the plural,
// which is true for any number.
const ONE_SITE_CAPTIONS: Record<string, string> = {
  summary: "Every Monday: last week's visitors, top pages and top sources for your site.",
  summary_monthly: "On the 1st of each month: last month's visitors, top pages and top sources for your site.",
  summary_yearly: "On 1 January: last year's visitors, top pages and top sources for your site.",
  summary_daily: "Every morning: yesterday's visitors, top pages and top sources for your site.",
}

/** True once the team's site list is known and holds at most one real site (the demo left out); false while unknown. */
function useOneSite(): boolean {
  const { sites, isLoading, error } = useSites()
  return !isLoading && !error && sites.filter((s) => !s.is_demo).length <= 1
}

// The yearly and daily summaries are betas (pulse-backend's internal/features/betas.json): each row shows only once
// /me says its beta is on for the team, so nobody is offered a switch for an email their team does not get. null (not
// known yet) hides it.
const YEARLY_SUMMARY_BETA = 'yearly-summary'
const DAILY_SUMMARY_BETA = 'daily-summary'

/** Iris's preferences document: null until the first answer; `failed` when the read failed with nothing to show. */
function usePrefsDocument() {
  const [doc, setDoc] = useState<PreferencesDocument | null>(null)
  const [failed, setFailed] = useState(false)
  const [retrying, setRetrying] = useState(false)

  const load = useCallback(
    () =>
      getPrefsDocument()
        .then((d) => {
          setDoc(d)
          setFailed(false)
        })
        .catch(() => setFailed(true)),
    [],
  )

  useEffect(() => {
    void load()
  }, [load])

  const retry = async () => {
    setRetrying(true)
    await load()
    setRetrying(false)
  }

  return { doc, setDoc, failed, retry, retrying }
}

/**
 * The line a server that cannot send email shows under the lead (Community Edition plan §18, block 7 B, line W1, as the
 * owner picked them on 07-12-2026): a quiet dot, the words, and the way to connect email. Its switches are turned off
 * while it shows.
 */
function NoEmailLine() {
  return (
    <p data-notif-no-email="" className="mt-3 flex items-start gap-2 text-sm text-neutral-300">
      <span aria-hidden="true" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-neutral-500" />
      <span>
        This server cannot send email yet, so Pulse sends no emails for now. These switches turn on once email is connected.{' '}
        <a href={docsUrl('/pulse/self-hosting/email')} target="_blank" rel="noopener noreferrer" className="text-white underline underline-offset-2 hover:text-neutral-300">
          How to connect email
        </a>
      </span>
    </p>
  )
}

export default function NotificationsPage() {
  const { user } = useAuth()
  const alone = useTeamState() === 'alone'
  const { doc, setDoc, failed, retry, retrying } = usePrefsDocument()
  const [saving, setSaving] = useState(false)
  const yearlyBeta = useFeature(YEARLY_SUMMARY_BETA) === true
  const dailyBeta = useFeature(DAILY_SUMMARY_BETA) === true
  const oneSite = useOneSite()
  // Only a Community Edition server says it cannot send email; Cloud's document never carries the field.
  const noEmail = doc?.email_connected === false

  // One group's write. The server's answer is the new state; a refusal (a 422 from Iris's trigger, or anything else)
  // leaves the switch where the server last said it was.
  const writeEmail = useCallback(
    async (categoryId: string, email: boolean) => {
      if (saving) return
      setSaving(true)
      try {
        const next = await updatePrefs({ categories: { [categoryId]: { email } } })
        setDoc(Array.isArray(next?.categories) ? next : await getPrefsDocument())
      } catch {
        toast.error("Couldn't save. Try again.")
      } finally {
        setSaving(false)
      }
    },
    [saving, setDoc],
  )

  // The registry's list is the page's order AND its filter: the document also carries groups this page never shows
  // (Ciphera ID's own, and internal ones for staff), so a group is drawn only when this list names it (§12.11.1).
  // Team is drawn for everyone, somebody alone in this team included: the switches are the person's across every team
  // (one document per person), so they may have teammates elsewhere (§13.3). The weekly summary is drawn for everyone
  // too since 09-11-2026, when it left beta, and the monthly summary since 16-11-2026. The yearly and daily summaries are
  // drawn only while their betas are on for the team.
  const groups = useMemo(() => {
    const byId = new Map((doc?.categories ?? []).map((c) => [c.category_id, c]))
    return NOTIFICATION_CATEGORIES.filter((k) => (k.id !== 'summary_yearly' || yearlyBeta) && (k.id !== 'summary_daily' || dailyBeta))
      .map((k) => byId.get(k.id))
      .filter((c): c is CategoryPreferenceDoc => c !== undefined)
  }, [doc, yearlyBeta, dailyBeta])

  if (!user || (!doc && !failed)) return <SettingsLoadingState rows={6} />

  return (
    <KitPage>
      <KitSection
        title="Pulse emails"
        description={alone ? 'Pulse emails you when these happen.' : "Pulse emails you when these happen. Each switch is yours alone, not the team's."}
        icon={<EnvelopeSimple />}
        note={noEmail ? <NoEmailLine /> : undefined}
      >
        <KitRows>
          {!doc ? (
            <KitRow
              state
              icon={<WarningCircle weight="fill" />}
              tone="coral"
              label="Couldn't load your email settings"
              control={
                <Button variant="outline" size="sm" onClick={() => void retry()} disabled={retrying}>
                  Try again
                </Button>
              }
            />
          ) : groups.length === 0 ? (
            <EmptyState icon={<EnvelopeSimple />} title="No emails to set up yet" description="They show here once Pulse has some for your account." />
          ) : (
            groups.map((c) => (
              <div key={c.category_id} data-notif-email-group={c.category_id}>
                <KitRow
                  label={c.display_name}
                  caption={(oneSite && ONE_SITE_CAPTIONS[c.category_id]) || CAPTIONS[c.category_id]}
                  control={
                    c.suppressible ? (
                      <Toggle
                        checked={c.email}
                        disabled={saving || noEmail}
                        aria-label={`Email for ${c.display_name}`}
                        onChange={() => void writeEmail(c.category_id, !c.email)}
                      />
                    ) : (
                      <span data-notif-always="" className="text-xs text-muted-foreground">Always on</span>
                    )
                  }
                />
              </div>
            ))
          )}
        </KitRows>
      </KitSection>

      <SignInEmails emailOff={noEmail} />

      {ReportsRow && <ReportsRow alone={alone} oneSite={oneSite} />}
    </KitPage>
  )
}
