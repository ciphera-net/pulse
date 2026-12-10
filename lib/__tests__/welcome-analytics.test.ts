// Onboarding-funnel analytics: the triple emit (window.pulse.track, the
// pulse_welcome CustomEvent, the sessionStorage debug queue) and the exact
// event names + stringified props. The names are the funnel's schema — a
// rename here silently splits the funnel series server-side, so they are
// pinned. window.pulse is a mock: the real script refuses automated browsers
// (navigator.webdriver), which is exactly why this is a unit test and not a
// Playwright assertion.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import {
  trackWelcomeStepView,
  trackWelcomeWorkspaceCreated,
  trackWelcomeSiteAdded,
  trackWelcomeSiteSkipped,
  trackWelcomeCompleted,
  trackWelcomeScriptCopied,
  trackWelcomePlatformPicked,
  trackWelcomeInstallContinued,
  trackWelcomeSetupLinkEmailed,
  trackWelcomeHeardFromShown,
  trackWelcomeHeardFromAnswered,
  trackWelcomeHeardFromSkipped,
  trackOnboardingChipOpened,
  trackOnboardingItemClicked,
  trackOnboardingDismissed,
  trackSiteFirstData,
  trackSignedUp,
  trackPlanPurchased,
  trackPlanPicked,
  trackCheckoutStarted,
  trackPlanChanged,
  trackPlanCancelled,
  trackPlanResumed,
  trackPaymentMethodChanged,
  noteInstallStatus,
} from '@/lib/welcomeAnalytics'

const track = vi.fn()

beforeEach(() => {
  sessionStorage.clear()
  track.mockClear()
  ;(window as unknown as { pulse: unknown }).pulse = { track, cleanPath: () => '/' }
})

afterEach(() => {
  delete (window as unknown as { pulse?: unknown }).pulse
})

describe('welcome analytics', () => {
  it('step view carries number and segment name', () => {
    trackWelcomeStepView(2, 'site')
    expect(track).toHaveBeenCalledWith('welcome_step_view', { step: '2', step_name: 'site' }, undefined)
  })

  it('workspace created carries the pending-checkout flag as a string', () => {
    trackWelcomeWorkspaceCreated(true)
    expect(track).toHaveBeenCalledWith('welcome_workspace_created', { had_pending_checkout: 'true' }, undefined)
  })

  it('site added / skipped / completed use the pinned names', () => {
    trackWelcomeSiteAdded()
    trackWelcomeSiteSkipped()
    trackWelcomeCompleted(false)
    expect(track).toHaveBeenNthCalledWith(1, 'welcome_site_added', { added_site: 'true' }, undefined)
    expect(track).toHaveBeenNthCalledWith(2, 'welcome_site_skipped', undefined, undefined)
    expect(track).toHaveBeenNthCalledWith(3, 'welcome_completed', { added_site: 'false' }, undefined)
  })

  // The install step's three counters. The names and the stringified props are
  // the funnel's schema, like every name in this file.
  it('install step events carry the platform id and the installed flag as strings', () => {
    trackWelcomeScriptCopied()
    trackWelcomePlatformPicked('wordpress')
    trackWelcomeInstallContinued(false)
    trackWelcomeInstallContinued(true)
    expect(track).toHaveBeenNthCalledWith(1, 'welcome_script_copied', undefined, undefined)
    expect(track).toHaveBeenNthCalledWith(2, 'welcome_platform_picked', { platform: 'wordpress' }, undefined)
    expect(track).toHaveBeenNthCalledWith(3, 'welcome_install_continued', { installed: 'false' }, undefined)
    expect(track).toHaveBeenNthCalledWith(4, 'welcome_install_continued', { installed: 'true' }, undefined)
  })

  // The setup flow's first screen on a phone: a link to it emailed to the person, counted with nothing about them.
  it('a setup link emailed from a phone uses its pinned name and sends nothing else', () => {
    trackWelcomeSetupLinkEmailed()
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith('welcome_setup_link_emailed', undefined, undefined)
  })

  // "How did you hear about Pulse?": shown, answered and skipped, counted with nothing else. The answer stays in Pulse's
  // database (R168: no event property), so no event may carry it, nor the words under Other.
  it('the question before the setup uses its three pinned names and sends nothing with them', () => {
    trackWelcomeHeardFromShown()
    trackWelcomeHeardFromAnswered()
    trackWelcomeHeardFromSkipped()
    expect(track.mock.calls).toEqual([
      ['welcome_heard_from_shown', undefined, undefined],
      ['welcome_heard_from_answered', undefined, undefined],
      ['welcome_heard_from_skipped', undefined, undefined],
    ])
  })

  it('chip events carry item key and completed count', () => {
    trackOnboardingChipOpened(2)
    trackOnboardingItemClicked('goal')
    trackOnboardingDismissed(3)
    expect(track).toHaveBeenNthCalledWith(1, 'onboarding_chip_opened', { completed_count: '2' }, undefined)
    expect(track).toHaveBeenNthCalledWith(2, 'onboarding_item_clicked', { item: 'goal' }, undefined)
    expect(track).toHaveBeenNthCalledWith(3, 'onboarding_dismissed', { completed_count: '3' }, undefined)
  })

  it('site first data uses the pinned name, sends no site id, and counts a site once', () => {
    trackSiteFirstData('site-a')
    trackSiteFirstData('site-a')
    trackSiteFirstData('site-b')
    expect(track).toHaveBeenCalledTimes(2)
    expect(track).toHaveBeenNthCalledWith(1, 'site_first_data', undefined, undefined)
    expect(track).toHaveBeenNthCalledWith(2, 'site_first_data', undefined, undefined)
  })

  // A sign-up, whichever button led to it: the name is pinned, nothing travels with it, and a page counts it once.
  it('a sign-up uses the pinned name, sends nothing else, and counts once per page', () => {
    trackSignedUp()
    trackSignedUp()
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith('signed_up', undefined, undefined)
  })

  // The conversion Pulse's own site counts per source: the name and its one prop are pinned like the rest, and
  // nothing about the payment travels with it.
  it('a confirmed purchase uses the pinned name, says only which screen confirmed it, and counts once per screen', () => {
    trackPlanPurchased('setup')
    trackPlanPurchased('setup')
    trackPlanPurchased('switch')
    trackPlanPurchased('switch')
    expect(track).toHaveBeenCalledTimes(2)
    expect(track).toHaveBeenNthCalledWith(1, 'plan_purchased', { from: 'setup' }, undefined)
    expect(track).toHaveBeenNthCalledWith(2, 'plan_purchased', { from: 'switch' }, undefined)
  })

  // The billing steps: pinned names, and only the enums below travel.
  it('the billing steps use the pinned names and send only their enum', () => {
    trackPlanPicked('setup')
    trackPlanPicked('switch')
    trackCheckoutStarted('setup')
    trackCheckoutStarted('switch')
    trackCheckoutStarted('offer')
    trackPlanChanged('upgrade')
    trackPlanChanged('downgrade')
    trackPlanCancelled()
    trackPlanResumed()
    trackPaymentMethodChanged()
    expect(track.mock.calls).toEqual([
      ['plan_picked', { from: 'setup' }, undefined],
      ['plan_picked', { from: 'switch' }, undefined],
      ['checkout_started', { from: 'setup' }, undefined],
      ['checkout_started', { from: 'switch' }, undefined],
      ['checkout_started', { from: 'offer' }, undefined],
      ['plan_changed', { direction: 'upgrade' }, undefined],
      ['plan_changed', { direction: 'downgrade' }, undefined],
      ['plan_cancelled', undefined, undefined],
      ['plan_resumed', undefined, undefined],
      ['payment_method_changed', undefined, undefined],
    ])
  })

  it('dispatches the pulse_welcome CustomEvent and appends the debug queue', () => {
    const seen: unknown[] = []
    const listener = (e: Event) => seen.push((e as CustomEvent).detail)
    window.addEventListener('pulse_welcome', listener)
    trackWelcomeSiteAdded()
    window.removeEventListener('pulse_welcome', listener)
    expect(seen).toEqual([{ event: 'welcome_site_added', added_site: true }])
    const queue = JSON.parse(sessionStorage.getItem('pulse_welcome_events') || '[]')
    expect(queue).toHaveLength(1)
    expect(queue[0].event).toBe('welcome_site_added')
  })

  it('survives a missing window.pulse — analytics must never break onboarding', () => {
    delete (window as unknown as { pulse?: unknown }).pulse
    expect(() => trackWelcomeCompleted(true)).not.toThrow()
    const queue = JSON.parse(sessionStorage.getItem('pulse_welcome_events') || '[]')
    expect(queue).toHaveLength(1)
  })
})

describe('first data from any screen that waits for it (PUL-101)', () => {
  const NONE = { first_event_at: null }
  const SOME = { first_event_at: '2026-11-29T20:40:00Z' }

  it('counts a site seen with no event and then with one, once', () => {
    noteInstallStatus('note-waits', NONE)
    noteInstallStatus('note-waits', NONE)
    expect(track).not.toHaveBeenCalled()
    noteInstallStatus('note-waits', SOME)
    noteInstallStatus('note-waits', SOME)
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith('site_first_data', undefined, undefined)
  })

  it('never counts a site that already had data when first seen', () => {
    noteInstallStatus('note-had-data', SOME)
    noteInstallStatus('note-had-data', SOME)
    expect(track).not.toHaveBeenCalled()
  })

  it('ignores a read that has not answered yet', () => {
    noteInstallStatus('note-unanswered', undefined)
    noteInstallStatus('note-unanswered', SOME)
    expect(track).not.toHaveBeenCalled()
  })

  it('keeps sites apart', () => {
    noteInstallStatus('note-apart-a', NONE)
    noteInstallStatus('note-apart-b', SOME)
    noteInstallStatus('note-apart-a', SOME)
    expect(track).toHaveBeenCalledTimes(1)
  })

  it('counts a site once whether the setup screen or another screen saw it first', () => {
    noteInstallStatus('note-setup-after', NONE)
    noteInstallStatus('note-setup-after', SOME)
    trackSiteFirstData('note-setup-after')
    trackSiteFirstData('note-setup-before')
    noteInstallStatus('note-setup-before', NONE)
    noteInstallStatus('note-setup-before', SOME)
    expect(track).toHaveBeenCalledTimes(2)
  })
})
