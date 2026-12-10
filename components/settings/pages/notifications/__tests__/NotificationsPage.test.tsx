// Settings → Notifications (settings overhaul P11): every email switch on one page (R41), only the person's own (R42),
// grouped by sender (R43), in the copy deck's words (§12.7, §13). The reads and writes are today's: Iris's preferences
// document for Pulse's groups, the session user's preferences for Ciphera ID's sign-in emails.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { SWRConfig } from 'swr'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import type { CategoryPreferenceDoc, PreferencesDocument } from '@/lib/api/notifications-preferences'

// --- Mocks ---------------------------------------------------------------

const h = vi.hoisted(() => ({
  getPrefsDocument: vi.fn(),
  updatePrefs: vi.fn(),
  updateUserPreferences: vi.fn(),
  listSites: vi.fn(),
  getScheduleSummary: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
  user: null as null | {
    id: string
    email: string
    totp_enabled: boolean
    org_id?: string
    role?: string
    preferences?: { email_notifications?: Record<string, boolean> }
  },
  teamState: 'team' as 'alone' | 'team' | null,
  perms: new Set<string>(),
  yearlyBeta: false as boolean | null,
  dailyBeta: false as boolean | null,
}))

vi.mock('@/lib/api/notifications-preferences', () => ({
  getPrefsDocument: () => h.getPrefsDocument(),
  updatePrefs: (w: unknown) => h.updatePrefs(w),
}))
vi.mock('@/lib/api/user', () => ({ updateUserPreferences: (p: unknown) => h.updateUserPreferences(p) }))
// listSites is mocked: the page reads the team's sites only to word the summaries' captions for a team with one site
// (ask 18), and the schedule count never waits for it (Reports and invoices, below).
vi.mock('@/lib/api/sites', () => ({ listSites: () => h.listSites() }))
vi.mock('@/lib/api/reports', () => ({ getScheduleSummary: () => h.getScheduleSummary() }))
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: h.user, refresh: h.refresh }) }))
vi.mock('@/lib/hooks/useTeamState', () => ({ useTeamState: () => h.teamState }))
// The yearly and daily summaries' rows follow their betas (useFeature('yearly-summary'), useFeature('daily-summary')):
// null until /me answers.
vi.mock('@/lib/features', () => ({
  useFeature: (flag: string) => (flag === 'yearly-summary' ? h.yearlyBeta : flag === 'daily-summary' ? h.dailyBeta : false),
}))
vi.mock('@/lib/auth/permissions', () => ({ useCan: (perm: string) => h.perms.has(perm) }))
vi.mock('next/link', () => ({
  default: ({ children, href, ...props }: { children: ReactNode; href: string }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))
// Facet's real switch and buttons; only the toast is caught, to read the words it is given.
vi.mock('@ciphera-net/facet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ciphera-net/facet')>()),
  toast: { error: (...a: unknown[]) => h.toastError(...a), success: vi.fn() },
}))

import NotificationsPage from '../NotificationsPage'
import { SignInEmails } from '../SignInEmails'
import { createRoot } from 'react-dom/client'

// --- Fixtures ------------------------------------------------------------

function cat(id: string, displayName: string, over: Partial<CategoryPreferenceDoc> = {}): CategoryPreferenceDoc {
  const critical = id === 'billing' || id === 'security'
  return {
    category_id: id,
    display_name: displayName,
    criticality: critical ? 'critical' : 'standard',
    suppressible: !critical,
    default_email: true,
    email: true,
    stored: false,
    ...over,
  }
}

// Shaped like production's answer: the document also carries groups the page never shows (Ciphera ID's own and the
// staff-only ones, round 11 found while drawing 1), and Team.
function doc(categories?: CategoryPreferenceDoc[]): PreferencesDocument {
  return {
    product: 'pulse',
    categories: categories ?? [
      cat('billing', 'Billing'),
      cat('security', 'Security'),
      // The inactive-team emails (13-11-2026): not suppressible in Iris, as production's document carries it.
      cat('account', 'Account', { criticality: 'critical', suppressible: false }),
      cat('uptime', 'Monitoring'),
      cat('site', 'Site activity', { email: false, stored: true }),
      cat('team', 'Team'),
      cat('system', 'System'),
      cat('lifecycle', 'Getting started'),
      cat('summary', 'Weekly summary'),
      cat('summary_monthly', 'Monthly summary'),
      cat('summary_yearly', 'Yearly summary'),
      // The daily summary starts off (iris migration 061: in-app only by default), as production's document carries it.
      cat('summary_daily', 'Daily summary', { default_email: false, email: false }),
      cat('identity', 'Account & sign-in', { suppressible: false }),
      cat('operator', 'Operator', { suppressible: false }),
    ],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  h.user = { id: 'u1', email: '', totp_enabled: false, org_id: 'org-1', role: 'owner' }
  h.teamState = 'team'
  h.perms = new Set(['analytics.export', 'billing.view'])
  h.yearlyBeta = false
  h.dailyBeta = false
  h.getPrefsDocument.mockResolvedValue(doc())
  // The PUT answers with the stored truth re-read: the fixture applies the write to a fresh document, as Iris does.
  h.updatePrefs.mockImplementation(async (w: { categories: Record<string, { email: boolean }> }) => {
    const next = doc()
    for (const [id, write] of Object.entries(w.categories)) {
      const c = next.categories.find((x) => x.category_id === id)
      if (c) Object.assign(c, { email: write.email, stored: true })
    }
    return { ...next, ok: true }
  })
  h.updateUserPreferences.mockResolvedValue(undefined)
  h.refresh.mockResolvedValue(undefined)
  // A team with two sites unless a test says otherwise: the captions' plural, true for any number.
  h.listSites.mockResolvedValue([
    { id: 's1', domain: 'one.example.com', name: 'One' },
    { id: 's2', domain: 'two.example.com', name: 'Two' },
  ])
  h.getScheduleSummary.mockResolvedValue({ running: 3 })
})

const renderPage = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>
      <NotificationsPage />
    </SWRConfig>,
  )

const ready = () => screen.findByRole('heading', { level: 2, name: 'Pulse emails' })
const section = (title: string) => document.querySelector(`[data-kit-section="${title}"]`) as HTMLElement
const switchFor = (name: string) => screen.getByRole('switch', { name: `Email for ${name}` })
const rowOf = (label: string) => screen.getByText(label, { selector: 'span' }).closest('[data-kit-row]') as HTMLElement

// --- The page ------------------------------------------------------------

describe('NotificationsPage: the page (R42 option G, R43 option I)', () => {
  it('on a server that cannot send email: line W1 under the lead and every email switch off (CE plan §18, block 7 B)', async () => {
    h.getPrefsDocument.mockResolvedValue({ ...doc(), email_connected: false })
    renderPage()
    await ready()
    const line = document.querySelector('[data-notif-no-email]') as HTMLElement
    expect(line).not.toBeNull()
    expect(line.textContent).toBe(
      'This server cannot send email yet, so Pulse sends no emails for now. These switches turn on once email is connected. How to connect email',
    )
    expect(within(line).getByRole('link', { name: 'How to connect email' })).toHaveAttribute('target', '_blank')
    const switches = screen.getAllByRole('switch')
    expect(switches.length).toBeGreaterThan(5)
    for (const sw of switches) expect(sw).toBeDisabled()
  })

  it("Cloud's document carries no email_connected: no line, and the switches work", async () => {
    renderPage()
    await ready()
    expect(document.querySelector('[data-notif-no-email]')).toBeNull()
    expect(switchFor('Weekly summary')).not.toBeDisabled()
  })

  it('draws three sections in order, by sender, each with its line in the deck words', async () => {
    renderPage()
    await ready()
    const titles = [...document.querySelectorAll('[data-kit-section]')].map((s) => s.getAttribute('data-kit-section'))
    expect(titles).toEqual(['Pulse emails', 'Sign-in emails', 'Reports'])
    expect(within(section('Pulse emails')).getByText("Pulse emails you when these happen. Each switch is yours alone, not the team's.")).toBeInTheDocument()
    expect(within(section('Sign-in emails')).getByText('Sent by Ciphera ID, the sign-in behind Pulse.')).toBeInTheDocument()
    expect(within(section('Reports')).getByText('Your team sets these up in Sharing.')).toBeInTheDocument()
    // R6: every heading carries its icon.
    expect(document.querySelectorAll('h2 [data-kit-icon="heading"] svg')).toHaveLength(3)
  })

  it('talks to somebody alone without the team (PULSE-59)', async () => {
    h.teamState = 'alone'
    renderPage()
    await ready()
    expect(within(section('Pulse emails')).getByText('Pulse emails you when these happen.')).toBeInTheDocument()
    expect(within(section('Reports')).getByText('You set these up in Sharing.')).toBeInTheDocument()
    expect(screen.queryByText('Billing email')).toBeNull()
  })

  it('uses the team words while the team state is not known (null)', async () => {
    h.teamState = null
    renderPage()
    await ready()
    expect(screen.getByText("Pulse emails you when these happen. Each switch is yours alone, not the team's.")).toBeInTheDocument()
    expect(screen.queryByText('Billing email')).toBeNull()
  })

  it('shows the loading skeleton, not a blank page, until the email document answers', () => {
    h.getPrefsDocument.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument()
    expect(document.querySelector('[data-kit]')).toBeNull()
  })

  it('carries no save bar and no destructive action: every switch acts at once', async () => {
    renderPage()
    await ready()
    expect(screen.queryByText(/Danger zone/i)).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull()
  })
})

// --- Pulse emails ----------------------------------------------------------

describe('NotificationsPage: Pulse emails', () => {
  it("draws the registry's groups in its order, Team included, never a group the registry list does not name", async () => {
    renderPage()
    await ready()
    const ids = [...document.querySelectorAll('[data-notif-email-group]')].map((el) => el.getAttribute('data-notif-email-group'))
    expect(ids).toEqual(['billing', 'security', 'account', 'uptime', 'site', 'team', 'system', 'lifecycle', 'summary', 'summary_monthly'])
    expect(screen.queryByText('Account & sign-in')).toBeNull()
    expect(screen.queryByText('Operator')).toBeNull()
  })

  it('captions every group in the deck words', async () => {
    renderPage()
    await ready()
    for (const line of [
      "Renewals, plan changes and event use. Invoices, failed payments and refunds go to the team's owner.",
      'A new API key, or a dashboard shared by link, in your team.',
      "A notice 30 days before a site's oldest visits are first deleted, two warnings 30 and 7 days before an inactive team is deleted, and the email that confirms the deletion.",
      'A monitored site going down or coming back, a certificate about to expire, and a tracking script that goes quiet.',
      "Performance scores that drop or recover, pages losing visits, a named event's first conversion, finished imports and growth reports.",
      'A change to your role in the team.',
      'Announcements and scheduled maintenance from Ciphera.',
      'Reminders while a site has no visits, the note when the first visit arrives, and a note if your team goes quiet.',
    ]) {
      expect(screen.getByText(line)).toBeInTheDocument()
    }
  })

  it('draws Team with its switch, for somebody alone in this team too: a role change is emailed again (§13.3)', async () => {
    for (const state of ['team', 'alone'] as const) {
      h.teamState = state
      const { unmount } = renderPage()
      await ready()
      const team = document.querySelector('[data-notif-email-group="team"]') as HTMLElement
      expect(team, state).not.toBeNull()
      expect(within(team).getByText('A change to your role in the team.')).toBeInTheDocument()
      expect(within(team).getByRole('switch', { name: 'Email for Team' })).toBeInTheDocument()
      unmount()
    }
  })

  it('says Always on with no switch for a group that cannot be suppressed, read from `suppressible`', async () => {
    renderPage()
    await ready()
    expect(within(rowOf('Billing')).getByText('Always on')).toBeInTheDocument()
    expect(within(rowOf('Security')).getByText('Always on')).toBeInTheDocument()
    expect(within(rowOf('Account')).getByText('Always on')).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: 'Email for Billing' })).toBeNull()
    expect(screen.queryByRole('switch', { name: 'Email for Security' })).toBeNull()
    expect(screen.queryByRole('switch', { name: 'Email for Account' })).toBeNull()
  })

  it('locks a row from `suppressible`, never from the criticality word', async () => {
    h.getPrefsDocument.mockResolvedValue(doc([cat('uptime', 'Monitoring', { suppressible: false }), cat('site', 'Site activity', { criticality: 'critical', suppressible: true })]))
    renderPage()
    await ready()
    expect(within(rowOf('Monitoring')).getByText('Always on')).toBeInTheDocument()
    expect(switchFor('Site activity')).toBeInTheDocument()
  })

  it('shows each switch as the server answered it', async () => {
    renderPage()
    await ready()
    expect(switchFor('Monitoring')).toHaveAttribute('aria-checked', 'true')
    expect(switchFor('Site activity')).toHaveAttribute('aria-checked', 'false')
  })

  it('🔴 a flip writes ONE boolean for ONE group and adopts the server answer', async () => {
    renderPage()
    await ready()
    fireEvent.click(switchFor('Monitoring'))
    await waitFor(() => expect(h.updatePrefs).toHaveBeenCalledTimes(1))
    expect(h.updatePrefs).toHaveBeenCalledWith({ categories: { uptime: { email: false } } })
    await waitFor(() => expect(switchFor('Monitoring')).toHaveAttribute('aria-checked', 'false'))
    expect(h.toastError).not.toHaveBeenCalled()
  })

  it('keeps the server truth when the server disagrees with the click', async () => {
    h.updatePrefs.mockResolvedValue({ ...doc(), ok: true })
    renderPage()
    await ready()
    fireEvent.click(switchFor('Monitoring'))
    await waitFor(() => expect(h.updatePrefs).toHaveBeenCalled())
    await waitFor(() => expect(switchFor('Monitoring')).not.toBeDisabled())
    expect(switchFor('Monitoring')).toHaveAttribute('aria-checked', 'true')
  })

  it('a failed write says the deck words, never Facet\'s, and leaves the switch where it was', async () => {
    h.updatePrefs.mockRejectedValue(Object.assign(new Error('forbidden'), { status: 403 }))
    renderPage()
    await ready()
    fireEvent.click(switchFor('Monitoring'))
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("Couldn't save. Try again."))
    expect(h.toastError).toHaveBeenCalledTimes(1)
    expect(switchFor('Monitoring')).toHaveAttribute('aria-checked', 'true')
    expect(switchFor('Monitoring')).not.toBeDisabled()
  })

  it('holds every Pulse switch while one write is on its way', async () => {
    let settle: (v: unknown) => void = () => {}
    h.updatePrefs.mockReturnValue(new Promise((r) => (settle = r)))
    renderPage()
    await ready()
    fireEvent.click(switchFor('Monitoring'))
    await waitFor(() => expect(switchFor('System')).toBeDisabled())
    fireEvent.click(switchFor('System'))
    expect(h.updatePrefs).toHaveBeenCalledTimes(1)
    settle({ ...doc(), ok: true })
    await waitFor(() => expect(switchFor('System')).not.toBeDisabled())
  })

  it('draws the weekly summary row for every team', async () => {
    renderPage()
    await ready()
    expect(switchFor('Weekly summary')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText("Every Monday: last week's visitors, top pages and top sources for each site that had visits.")).toBeInTheDocument()
    const ids = [...document.querySelectorAll('[data-notif-email-group]')].map((el) => el.getAttribute('data-notif-email-group'))
    expect(ids.slice(-2)).toEqual(['summary', 'summary_monthly'])
  })

  it('draws the monthly summary row for every team, after the weekly one', async () => {
    renderPage()
    await ready()
    expect(switchFor('Monthly summary')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText("On the 1st of each month: last month's visitors, top pages and top sources for each site that had visits.")).toBeInTheDocument()
    const ids = [...document.querySelectorAll('[data-notif-email-group]')].map((el) => el.getAttribute('data-notif-email-group'))
    expect(ids.slice(-2)).toEqual(['summary', 'summary_monthly'])
  })

  it.each([
    { state: 'on', beta: true, shows: true },
    { state: 'off', beta: false, shows: false },
    { state: 'not known yet', beta: null, shows: false },
  ] as const)('the yearly summary row follows its beta ($state)', async ({ beta, shows }) => {
    h.yearlyBeta = beta
    renderPage()
    await ready()
    const ids = [...document.querySelectorAll('[data-notif-email-group]')].map((el) => el.getAttribute('data-notif-email-group'))
    if (shows) {
      expect(switchFor('Yearly summary')).toHaveAttribute('aria-checked', 'true')
      expect(screen.getByText("On 1 January: last year's visitors, top pages and top sources for each site that had visits.")).toBeInTheDocument()
      expect(ids.slice(-3)).toEqual(['summary', 'summary_monthly', 'summary_yearly'])
    } else {
      expect(screen.queryByText('Yearly summary')).toBeNull()
      expect(ids.slice(-2)).toEqual(['summary', 'summary_monthly'])
    }
  })

  it.each([
    { state: 'on', beta: true, shows: true },
    { state: 'off', beta: false, shows: false },
    { state: 'not known yet', beta: null, shows: false },
  ] as const)('the daily summary row follows its beta and starts off ($state)', async ({ beta, shows }) => {
    h.dailyBeta = beta
    renderPage()
    await ready()
    const ids = [...document.querySelectorAll('[data-notif-email-group]')].map((el) => el.getAttribute('data-notif-email-group'))
    if (shows) {
      expect(switchFor('Daily summary')).toHaveAttribute('aria-checked', 'false')
      expect(screen.getByText("Every morning: yesterday's visitors, top pages and top sources for each site that had visits.")).toBeInTheDocument()
      expect(ids.slice(-3)).toEqual(['summary', 'summary_monthly', 'summary_daily'])
    } else {
      expect(screen.queryByText('Daily summary')).toBeNull()
      expect(ids.slice(-2)).toEqual(['summary', 'summary_monthly'])
    }
  })

  it('draws the daily summary row after the yearly one when both betas are on', async () => {
    h.yearlyBeta = true
    h.dailyBeta = true
    renderPage()
    await ready()
    const ids = [...document.querySelectorAll('[data-notif-email-group]')].map((el) => el.getAttribute('data-notif-email-group'))
    expect(ids.slice(-4)).toEqual(['summary', 'summary_monthly', 'summary_yearly', 'summary_daily'])
  })

  it('switching the daily summary on writes ONE boolean for its own group', async () => {
    h.dailyBeta = true
    renderPage()
    await ready()
    fireEvent.click(switchFor('Daily summary'))
    await waitFor(() => expect(h.updatePrefs).toHaveBeenCalledTimes(1))
    expect(h.updatePrefs).toHaveBeenCalledWith({ categories: { summary_daily: { email: true } } })
    await waitFor(() => expect(switchFor('Daily summary')).toHaveAttribute('aria-checked', 'true'))
    expect(h.toastError).not.toHaveBeenCalled()
  })

  it('says there is nothing to set up when the document has no group the page knows', async () => {
    h.getPrefsDocument.mockResolvedValue(doc([cat('identity', 'Account & sign-in')]))
    renderPage()
    await ready()
    expect(screen.getByText('No emails to set up yet')).toBeInTheDocument()
    expect(screen.getByText('They show here once Pulse has some for your account.')).toBeInTheDocument()
  })

  it('a failed read says so in its section, with Try again that reads again, and the rest of the page stays', async () => {
    h.getPrefsDocument.mockRejectedValueOnce(new Error('boom'))
    renderPage()
    await ready()
    const pulse = section('Pulse emails')
    expect(within(pulse).getByText("Couldn't load your email settings")).toBeInTheDocument()
    // The failure is drawn as a coral state, not a tinted panel.
    expect(pulse.querySelector('[data-kit-icon="state"]')?.className).toMatch(/\btext-destructive\b/)
    expect(switchFor('New sign-ins')).toBeInTheDocument()
    fireEvent.click(within(pulse).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('switch', { name: 'Email for Monitoring' })).toBeInTheDocument()
    expect(h.getPrefsDocument).toHaveBeenCalledTimes(2)
  })
})

// --- Sign-in emails --------------------------------------------------------

describe('NotificationsPage: Sign-in emails (Ciphera ID)', () => {
  it('draws the three switches in the deck words, each on when nothing is stored (absent means on)', async () => {
    renderPage()
    await ready()
    const signin = section('Sign-in emails')
    for (const [label, caption] of [
      ['New sign-ins', 'A browser signs in for the first time, or again after it was signed out.'],
      ['Password and recovery phrase', 'Your password changed or was reset, or your recovery phrase was used or replaced.'],
      ['Two-factor and passkeys', 'Two-factor turned on or off, a passkey added or removed, recovery codes replaced.'],
    ]) {
      expect(within(signin).getByText(label)).toBeInTheDocument()
      expect(within(signin).getByText(caption)).toBeInTheDocument()
      expect(switchFor(label)).toHaveAttribute('aria-checked', 'true')
    }
  })

  it('hydrates each switch from the stored preference', async () => {
    h.user = { ...h.user!, preferences: { email_notifications: { login_alerts: false, password_alerts: true } } }
    renderPage()
    await ready()
    expect(switchFor('New sign-ins')).toHaveAttribute('aria-checked', 'false')
    expect(switchFor('Password and recovery phrase')).toHaveAttribute('aria-checked', 'true')
    // Absent from the wire: on, as the sender treats it.
    expect(switchFor('Two-factor and passkeys')).toHaveAttribute('aria-checked', 'true')
  })

  it('🔴 writes back the WHOLE block as stored, with only the flipped key changed, then re-reads the session', async () => {
    // A key this app never reads rides along: the PUT replaces the block, so leaving it out would reset it.
    h.user = { ...h.user!, preferences: { email_notifications: { login_alerts: true, password_alerts: true, two_factor_alerts: false, file_downloads: true } } }
    renderPage()
    await ready()
    fireEvent.click(switchFor('Password and recovery phrase'))
    await waitFor(() =>
      expect(h.updateUserPreferences).toHaveBeenCalledWith({
        email_notifications: { login_alerts: true, password_alerts: false, two_factor_alerts: false, file_downloads: true },
      }),
    )
    await waitFor(() => expect(h.refresh).toHaveBeenCalledTimes(1))
    expect(switchFor('Password and recovery phrase')).toHaveAttribute('aria-checked', 'false')
  })

  it('🔴 a click right after the first paint writes the stored block, never the defaults', async () => {
    // The page draws its sections once SWR answers, outside act(), as in the browser: React then runs effects in a
    // later task. A click that lands between the commit and that task (here from a MutationObserver, which runs first)
    // must still write what the session holds. On 07-11-2026 a copy of the block that an effect filled in later sent
    // the defaults, dropping file_downloads and resetting two_factor_alerts (pulse main pipeline 2530).
    h.user = { ...h.user!, preferences: { email_notifications: { login_alerts: true, password_alerts: true, two_factor_alerts: false, file_downloads: true } } }
    const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    const actEnv = g.IS_REACT_ACT_ENVIRONMENT
    g.IS_REACT_ACT_ENVIRONMENT = false
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      const clicked = new Promise<void>((resolve) => {
        const mo = new MutationObserver(() => {
          const sw = host.querySelector<HTMLElement>('[role="switch"][aria-label="Email for Password and recovery phrase"]')
          if (!sw) return
          mo.disconnect()
          sw.click()
          resolve()
        })
        mo.observe(host, { childList: true, subtree: true })
      })
      root.render(<SignInEmails />)
      await clicked
      await waitFor(() => expect(h.updateUserPreferences).toHaveBeenCalledTimes(1))
      expect(h.updateUserPreferences).toHaveBeenCalledWith({
        email_notifications: { login_alerts: true, password_alerts: false, two_factor_alerts: false, file_downloads: true },
      })
    } finally {
      root.unmount()
      host.remove()
      g.IS_REACT_ACT_ENVIRONMENT = actEnv
    }
  })

  it('sends the key each switch claims to control', async () => {
    for (const [label, key] of [
      ['New sign-ins', 'login_alerts'],
      ['Password and recovery phrase', 'password_alerts'],
      ['Two-factor and passkeys', 'two_factor_alerts'],
    ]) {
      h.updateUserPreferences.mockClear()
      const { unmount } = renderPage()
      await ready()
      fireEvent.click(switchFor(label))
      await waitFor(() => expect(h.updateUserPreferences).toHaveBeenCalled())
      const sent = h.updateUserPreferences.mock.calls[0][0].email_notifications as Record<string, boolean>
      expect(Object.entries(sent).filter(([, v]) => v === false).map(([k]) => k)).toEqual([key])
      unmount()
    }
  })

  it('shows the session\'s block once it re-reads, and keeps the written one when the re-read brings nothing new', async () => {
    h.user = { ...h.user!, preferences: { email_notifications: { login_alerts: true } } }
    // refresh() swallows a failed re-read: the session object stays the same, and the server holds what was written.
    renderPage()
    await ready()
    fireEvent.click(switchFor('New sign-ins'))
    await waitFor(() => expect(h.refresh).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(switchFor('New sign-ins')).not.toBeDisabled())
    expect(switchFor('New sign-ins')).toHaveAttribute('aria-checked', 'false')
    // A re-read that works replaces the session's user: from then on the switches show what it holds, here a value
    // another device saved meanwhile.
    h.refresh.mockImplementationOnce(async () => {
      h.user = { ...h.user!, preferences: { email_notifications: { login_alerts: false, password_alerts: false } } }
    })
    fireEvent.click(switchFor('Two-factor and passkeys'))
    await waitFor(() => expect(h.refresh).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(switchFor('Two-factor and passkeys')).not.toBeDisabled())
    expect(switchFor('Password and recovery phrase')).toHaveAttribute('aria-checked', 'false')
    expect(switchFor('Two-factor and passkeys')).toHaveAttribute('aria-checked', 'true')
  })

  it('offers no switch to flip while no one is signed in, so nothing can write the defaults over a stored block', () => {
    h.user = null
    render(<SignInEmails />)
    for (const label of ['New sign-ins', 'Password and recovery phrase', 'Two-factor and passkeys']) {
      expect(switchFor(label)).toBeDisabled()
    }
  })

  it('a failed write puts the switch back and says the deck words', async () => {
    h.updateUserPreferences.mockRejectedValueOnce(Object.assign(new Error('forbidden'), { status: 403 }))
    renderPage()
    await ready()
    fireEvent.click(switchFor('New sign-ins'))
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("Couldn't save. Try again."))
    expect(switchFor('New sign-ins')).toHaveAttribute('aria-checked', 'true')
    expect(h.refresh).not.toHaveBeenCalled()
  })

  it('says Account locked is always sent, with no switch, and names the other emails always sent', async () => {
    renderPage()
    await ready()
    const locked = rowOf('Account locked')
    expect(within(locked).getByText('Always sent')).toBeInTheDocument()
    expect(
      within(locked).getByText(
        "Ciphera ID locked your account after repeated wrong passwords or codes. Always sent, so someone holding your session can't turn it off.",
      ),
    ).toBeInTheDocument()
    expect(within(locked).queryByRole('switch')).toBeNull()
    expect(within(section('Sign-in emails')).getAllByRole('switch')).toHaveLength(3)
    expect(screen.getByText('Email changes, a sign-in used twice and account deletion are always sent too.')).toBeInTheDocument()
  })
})

// --- Reports and invoices ----------------------------------------------------

describe('NotificationsPage: Reports and invoices', () => {
  it("counts every site's scheduled emails in one request, the state leading the line in orange, and opens Sharing", async () => {
    h.listSites.mockReturnValue(new Promise(() => {})) // the count must not wait for the site list
    renderPage()
    await ready()
    const row = rowOf('Scheduled emails')
    await waitFor(() => expect(within(row).getByText('3 running')).toBeInTheDocument())
    expect(row.querySelector('[data-kit-status]')?.getAttribute('data-kit-status')).toBe('live')
    expect(within(row).getByText(/Growth reports emailed on the 1st, set up for each site in Sharing\.$/).textContent).toBe(
      '3 running · Growth reports emailed on the 1st, set up for each site in Sharing.',
    )
    // The server adds up every site the person can open: one read, shown while the site list has not answered.
    expect(h.getScheduleSummary).toHaveBeenCalledTimes(1)
    expect(within(row).getByRole('link', { name: 'Open Sharing' })).toHaveAttribute('href', '/settings/site/visibility')
  })

  it('says None yet in grey when no site has one', async () => {
    h.getScheduleSummary.mockResolvedValue({ running: 0 })
    renderPage()
    await ready()
    const row = rowOf('Scheduled emails')
    await waitFor(() => expect(within(row).getByText('None yet')).toBeInTheDocument())
    expect(row.querySelector('[data-kit-status]')?.getAttribute('data-kit-status')).toBe('off')
  })

  it('says in coral that it could not count them when the read fails, never None yet', async () => {
    h.getScheduleSummary.mockRejectedValue(new Error('boom'))
    renderPage()
    await ready()
    const row = rowOf('Scheduled emails')
    await waitFor(() => expect(within(row).getByText("Couldn't count them")).toBeInTheDocument())
    expect(row.querySelector('[data-kit-status]')?.getAttribute('data-kit-status')).toBe('broken')
    expect(within(row).queryByText('None yet')).toBeNull()
  })

  it('says it could not count them when the answer is not a count, never a number', async () => {
    h.getScheduleSummary.mockResolvedValue({})
    renderPage()
    await ready()
    const row = rowOf('Scheduled emails')
    await waitFor(() => expect(within(row).getByText("Couldn't count them")).toBeInTheDocument())
    expect(within(row).queryByText(/running|None yet/)).toBeNull()
  })

  it('reads no schedule and claims no count for somebody who may not read the list (analytics.export)', async () => {
    h.perms = new Set(['billing.view'])
    renderPage()
    await ready()
    const row = rowOf('Scheduled emails')
    expect(within(row).getByText('Growth reports emailed on the 1st, set up for each site in Sharing.')).toBeInTheDocument()
    expect(row.querySelector('[data-kit-status]')).toBeNull()
    expect(h.getScheduleSummary).not.toHaveBeenCalled()
    expect(within(row).getByRole('link', { name: 'Open Sharing' })).toBeInTheDocument()
  })

  it('has no billing email row and no Open Billing button: invoices go to the owner', async () => {
    renderPage()
    await ready()
    expect(screen.queryByText('Billing email')).toBeNull()
    expect(screen.queryByText('Open Billing')).toBeNull()
    expect(document.body.textContent).not.toMatch(/@/)
  })

  it('lists no schedules and no billing field here (G keeps them where they are made)', async () => {
    renderPage()
    await ready()
    await waitFor(() => expect(screen.getByText('3 running')).toBeInTheDocument())
    expect(screen.queryByText('Report s1')).toBeNull()
    expect(screen.queryByRole('button', { name: /Schedule emails|Stop sending/ })).toBeNull()
    expect(within(section('Reports')).getAllByRole('link')).toHaveLength(1)
  })
})

// --- What ships ------------------------------------------------------------

describe('NotificationsPage: the source', () => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
  const sources = readdirSync(dir)
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => [f, readFileSync(path.join(dir, f), 'utf8')] as const)
  const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it.each(sources)('%s: no dash, no ellipsis and no filler in its words', (_, src) => {
    const literals = code(src).match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g) ?? []
    expect(literals.filter((s) => /[—–]|\.\.\.|…/.test(s))).toEqual([])
    expect(literals.filter((s) => /\b(please|simply|just|easily)\b/i.test(s))).toEqual([])
  })

  it.each(sources)("%s: error words are the page's own, never Facet's helper", (_, src) => {
    expect(code(src)).not.toMatch(/getAuthErrorMessage/)
  })

  it.each(sources)('%s: no monospace, no chip, no tinted panel', (_, src) => {
    expect(code(src)).not.toMatch(/font-mono|StatusChip|bg-(green|amber|yellow|blue|emerald|red)-/)
  })
})

// --- One site (ask 18, 29-11-2026) -------------------------------------------

describe('NotificationsPage: a team with one site reads "your site"', () => {
  const one = { id: 's1', domain: 'example.com', name: 'Example' }
  const demo = { id: 'demo', domain: 'demo.example.com', name: 'Demo', is_demo: true }
  const ONE = [
    "Every Monday: last week's visitors, top pages and top sources for your site.",
    "On the 1st of each month: last month's visitors, top pages and top sources for your site.",
    "On 1 January: last year's visitors, top pages and top sources for your site.",
    "Every morning: yesterday's visitors, top pages and top sources for your site.",
    '3 running · Growth reports emailed on the 1st, set up for your site in Sharing.',
  ]
  const SEVERAL = [
    "Every Monday: last week's visitors, top pages and top sources for each site that had visits.",
    "On the 1st of each month: last month's visitors, top pages and top sources for each site that had visits.",
    "On 1 January: last year's visitors, top pages and top sources for each site that had visits.",
    "Every morning: yesterday's visitors, top pages and top sources for each site that had visits.",
    '3 running · Growth reports emailed on the 1st, set up for each site in Sharing.',
  ]
  const text = () => document.body.textContent ?? ''

  it.each([
    { name: 'one site', list: () => Promise.resolve([one]), one: true },
    { name: 'one site and the demo', list: () => Promise.resolve([one, demo]), one: true },
    { name: 'two sites', list: () => Promise.resolve([one, { ...one, id: 's2', domain: 'two.example.com' }]), one: false },
    { name: 'the list not known yet', list: () => new Promise(() => {}), one: false },
    { name: 'the list failed', list: () => Promise.reject(new Error('offline')), one: false },
  ])('$name', async ({ list, one: isOne }) => {
    h.yearlyBeta = true
    h.dailyBeta = true
    h.listSites.mockImplementation(list)
    renderPage()
    await ready()
    await waitFor(() => expect(text()).toContain('3 running'))
    const [want, never] = isOne ? [ONE, SEVERAL] : [SEVERAL, ONE]
    for (const line of want) await waitFor(() => expect(text()).toContain(line))
    for (const line of never) expect(text()).not.toContain(line)
  })
})
