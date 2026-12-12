import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { UptimeMonitor } from '@/lib/api/uptime'

// The Uptime module's add check popup and its edit (beta uptime-module; R15, round 14). What this pins:
//   - nothing is sent until the check has a name and an address;
//   - a plan's limit is said as a limit before the server has to (every minute on free), with the way to the plans;
//   - what the server refuses is shown where it belongs: under the field it names, or in the foot for the whole check,
//     a plan limit with the way to the plans;
//   - an edit sends the whole check, keeping what the popup does not show (its expected answer, timeout, places, and
//     whether it runs), and says Save; a check keeps its kind (no kind tiles in Edit check);
//   - a word on a page and an API check (phase 2) take their text beside the address, send it as the check's settings,
//     send nothing until it is filled in, show the server's refusal under it, and an edit holds it;
//   - a heartbeat (phase 3, round 6) asks no address: it shows the address its job calls before it is saved, sends its
//     token, interval and grace, says it is not checked from anywhere, makes a new address when the server says its
//     token is taken, says "Copied" only once the clipboard took it, and an edit holds and sends back its own address;
//   - a domain's expiry (phase 3, round 6) asks a domain and "Warn me", sends its warning and a day's interval whatever
//     the plan, says it is read once a day instead of how often and from where, and an edit holds its warning.
//   - from where (phase 4, R40): round 6's five places as toggles; a new check starts from Geneva, Frankfurt and
//     Virginia on Business; a press past the plan's places or its three says the server's own words at once (the plan's
//     with the way to the plans, the three's without: no plan has more); the last place never goes off; the places go
//     out in round 6's order, and an edit keeps the check's own; a page render with a new list of the same places keeps
//     what was typed.

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div data-testid="dialog-content">{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}))
// jsdom has no scrollIntoView; the Select keeps its highlighted option in view with it (as components/ui/__tests__/
// select-in-dialog.test.tsx stubs it).
Element.prototype.scrollIntoView = vi.fn()
vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }))

const created = vi.fn()
const updated = vi.fn()
// Each new heartbeat token in turn: 000…001, 000…002 (the real one is lib/api/__tests__/uptime-heartbeat.test.ts's).
let made = 0
const token = (n: number) => n.toString(16).padStart(32, '0')
// The check's alerts (phase 7): its read, its save and a test, over the real module (its address rules and lines).
const alertsRead = vi.fn()
const alertsSaved = vi.fn()
const alertTested = vi.fn()
vi.mock('@/lib/api/uptime', async (orig) => ({
  ...(await orig<typeof import('@/lib/api/uptime')>()),
  createUptimeCheck: (...args: unknown[]) => created(...args),
  updateUptimeCheck: (...args: unknown[]) => updated(...args),
  newHeartbeatToken: () => token(++made),
  heartbeatAddress: (t: string) => `https://pulse-api.test/heartbeat/${t}`,
  getUptimeAlerts: (...args: unknown[]) => alertsRead(...args),
  saveUptimeAlerts: (...args: unknown[]) => alertsSaved(...args),
  testUptimeAlert: (...args: unknown[]) => alertTested(...args),
}))

import { ApiError } from '@/lib/api/client'
import { CheckDialog } from '../CheckDialog'

const MONITOR: UptimeMonitor = {
  id: 'm1', site_id: 'site-1', name: 'Checkout', url: 'https://example.com/checkout', check_interval_seconds: 900,
  expected_status_code: 204, timeout_seconds: 10, enabled: false, last_checked_at: null, last_status: 'up',
  last_response_time_ms: null, tls_expires_at: null, tls_issuer: null, tls_checked_at: null, created_at: '', updated_at: '',
  kind: 'page', config: {}, places: ['gva'],
}

function open(props: Partial<React.ComponentProps<typeof CheckDialog>> = {}) {
  const onSaved = vi.fn()
  render(<CheckDialog open onClose={() => {}} siteId="site-1" domain="example.com" planMinInterval={60} onSaved={onSaved} {...props} />)
  return onSaved
}
const fill = (name: string, url: string) => {
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: name } })
  fireEvent.change(screen.getByLabelText('Address'), { target: { value: url } })
}
const submit = () => screen.getByRole('button', { name: /Add check|Save/ })

const NO_ALERTS = { email: 'team', slack: null, discord: null, webhook: null }

beforeEach(() => {
  created.mockReset()
  updated.mockReset()
  alertsRead.mockReset()
  alertsRead.mockResolvedValue(NO_ALERTS)
  alertsSaved.mockReset()
  alertsSaved.mockResolvedValue(NO_ALERTS)
  alertTested.mockReset()
  made = 0
})

describe('the add check popup', () => {
  it('sends nothing until the check has a name and an address, then sends the page check from Geneva', async () => {
    created.mockResolvedValue({ ...MONITOR, id: 'new' })
    const onSaved = open()
    expect(screen.getByRole('heading', { name: 'Add check' })).toBeTruthy()
    expect(submit()).toHaveProperty('disabled', true)
    fill(' Checkout ', ' https://example.com/checkout ')
    expect(submit()).toHaveProperty('disabled', false)
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(created).toHaveBeenCalledWith('site-1', { name: 'Checkout', kind: 'page', url: 'https://example.com/checkout', places: ['gva'], check_interval_seconds: 60 })
    // Its alerts as round 6 opens them (the team's emails, no destination): nothing to save.
    expect(alertsSaved).not.toHaveBeenCalled()
  })

  it('marks the chosen interval in the orange every other choice in the module uses (R62)', () => {
    open({})
    fill('Checkout', 'https://example.com/checkout')
    const often = document.querySelector('[aria-label="How often"]') as HTMLElement
    expect(often.querySelector('[data-facet-switcher-thumb]')?.getAttribute('data-tone')).toBe('solid')
  })

  it('says a free plan checks at most every 5 minutes, before the server has to, and opens on 5 minutes', () => {
    open({ planMinInterval: 300 })
    fill('Checkout', 'https://example.com/checkout')
    expect(screen.queryByText(/Your plan checks at most every 5 minutes/)).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: '1 minute' }))
    expect(screen.getByText(/Your plan checks at most every 5 minutes. Upgrade to check every minute./)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'See plans' }).getAttribute('href')).toBe('/switch')
    expect(submit()).toHaveProperty('disabled', true)
  })

  it('shows a refusal under the field it names', async () => {
    created.mockRejectedValue(new ApiError('refused', 422, { error: 'Check an address on example.com or one of its subdomains.', field: 'url' }))
    open()
    fill('Elsewhere', 'https://other.org/')
    fireEvent.click(submit())
    await waitFor(() => expect(screen.getByText('Check an address on example.com or one of its subdomains.')).toBeTruthy())
    expect(document.getElementById('check-address-error')).toBeTruthy()
  })

  it('shows a limit on the whole check in the foot, with the way to the plans', async () => {
    created.mockRejectedValue(new ApiError('limit', 403, { error: 'Your plan allows 3 checks a site. Upgrade to add more.', code: 'PLAN_LIMIT_EXCEEDED' }))
    open()
    fill('Fourth', 'https://example.com/four')
    fireEvent.click(submit())
    await waitFor(() => expect(screen.getByText(/Your plan allows 3 checks a site/)).toBeTruthy())
    expect(screen.getByRole('link', { name: 'See plans' })).toBeTruthy()
  })
})

describe('a word on a page and an API check', () => {
  it('offers the seven kinds the checker runs, and a page check has no text field', () => {
    open()
    expect([...document.querySelectorAll('[data-form-kind]')].map((r) => r.getAttribute('data-form-kind'))).toEqual(['page', 'keyword', 'api', 'port', 'dns', 'heartbeat', 'expiry'])
    expect(screen.queryByLabelText('Must say')).toBeNull()
    expect(screen.queryByLabelText('The answer must contain')).toBeNull()
  })

  it('sends a word on a page with its word, and nothing until the word is there', async () => {
    created.mockResolvedValue({ ...MONITOR, id: 'new', kind: 'keyword', config: { word: 'Pay now' } })
    const onSaved = open()
    fireEvent.click(screen.getByRole('radio', { name: /Word on a page/ }))
    fill('Checkout', 'https://example.com/checkout')
    expect(submit()).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Must say'), { target: { value: '  ' } })
    expect(submit()).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Must say'), { target: { value: ' Pay now ' } })
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(created).toHaveBeenCalledWith('site-1', { name: 'Checkout', kind: 'keyword', url: 'https://example.com/checkout', config: { word: 'Pay now' }, places: ['gva'], check_interval_seconds: 60 })
  })

  it('sends an API check with its text, and shows a refusal of the text under its field', async () => {
    created.mockRejectedValue(new ApiError('refused', 422, { error: 'Use one line of text.', field: 'contains' }))
    open()
    fireEvent.click(screen.getByRole('radio', { name: /API/ }))
    expect(screen.queryByLabelText('Must say')).toBeNull()
    fill('Shop API', 'https://api.example.com/health')
    fireEvent.change(screen.getByLabelText('The answer must contain'), { target: { value: '"status":"ok"' } })
    fireEvent.click(submit())
    await waitFor(() => expect(screen.getByText('Use one line of text.')).toBeTruthy())
    expect(created).toHaveBeenCalledWith('site-1', expect.objectContaining({ kind: 'api', config: { contains: '"status":"ok"' } }))
    expect(document.getElementById('check-answer-error')).toBeTruthy()
  })

  it('holds a word check\'s word on edit and sends it back with the whole check', async () => {
    const wordCheck: UptimeMonitor = { ...MONITOR, kind: 'keyword', config: { word: 'Pay now' } }
    updated.mockResolvedValue(wordCheck)
    const onSaved = open({ editing: wordCheck })
    // The kind is held, not offered: no kind tiles in Edit check, and the word check's own field.
    expect(screen.queryByRole('radiogroup', { name: 'What to check' })).toBeNull()
    expect((screen.getByLabelText('Must say') as HTMLInputElement).value).toBe('Pay now')
    fireEvent.change(screen.getByLabelText('Must say'), { target: { value: 'Place order' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(updated).toHaveBeenCalledWith('site-1', 'm1', {
      name: 'Checkout', kind: 'keyword', url: 'https://example.com/checkout', config: { word: 'Place order' }, places: ['gva'],
      check_interval_seconds: 900, expected_status_code: 204, timeout_seconds: 10, enabled: false,
    })
  })
})

describe('a port and a DNS check', () => {
  it('sends a port check with its host and port, and nothing until the port is a port', async () => {
    created.mockResolvedValue({ ...MONITOR, id: 'new', kind: 'port', url: 'mail.example.com', config: { port: 587 } })
    const onSaved = open()
    fireEvent.click(screen.getByRole('radio', { name: /^Port/ }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Mail server' } })
    fireEvent.change(screen.getByLabelText('Host'), { target: { value: 'mail.example.com' } })
    expect(submit()).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Port'), { target: { value: '70000' } })
    expect(submit()).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Port'), { target: { value: '587' } })
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(created).toHaveBeenCalledWith('site-1', { name: 'Mail server', kind: 'port', url: 'mail.example.com', config: { port: 587 }, places: ['gva'], check_interval_seconds: 60 })
  })

  it('sends a DNS check with its record and what it must point to, and shows a refusal under that field', async () => {
    created.mockRejectedValue(new ApiError('refused', 422, { error: 'Enter an IPv4 address, such as 203.0.113.7.', field: 'points_to' }))
    open()
    fireEvent.click(screen.getByRole('radio', { name: /^DNS/ }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'DNS' } })
    fireEvent.change(screen.getByLabelText('Domain'), { target: { value: 'example.com' } })
    expect(submit()).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Must point to'), { target: { value: ' 2001:db8::7 ' } })
    fireEvent.click(submit())
    await waitFor(() => expect(screen.getByText('Enter an IPv4 address, such as 203.0.113.7.')).toBeTruthy())
    expect(created).toHaveBeenCalledWith('site-1', expect.objectContaining({ kind: 'dns', url: 'example.com', config: { record: 'A', points_to: '2001:db8::7' } }))
    expect(document.getElementById('check-points-error')).toBeTruthy()
  })

  it('holds a DNS check\'s record and target on edit', () => {
    open({ editing: { ...MONITOR, kind: 'dns', url: 'example.com', config: { record: 'MX', points_to: 'mail.example.net' } } })
    expect((screen.getByLabelText('Must point to') as HTMLInputElement).value).toBe('mail.example.net')
    expect(document.getElementById('check-record')?.textContent).toContain('MX')
  })
})

describe('a heartbeat', () => {
  const address = () => document.querySelector('[data-form-heartbeat-address]')?.textContent

  it('shows the address its job calls before saving, and sends its token, timing and no address', async () => {
    created.mockResolvedValue({ ...MONITOR, id: 'new', kind: 'heartbeat', url: '', heartbeat_token: token(1) })
    const onSaved = open()
    fireEvent.click(screen.getByRole('radio', { name: /^Heartbeat/ }))
    expect(screen.queryByLabelText('Address')).toBeNull()
    expect(address()).toBe(`https://pulse-api.test/heartbeat/${token(1)}`)
    expect(screen.getByText('If no call comes in time, Pulse counts the job as down.')).toBeTruthy()
    expect(document.querySelector('[data-form-card="where"]')?.textContent).toBe('A heartbeat comes to Pulse, so it is not checked from anywhere. Its timing is set above.')
    expect(screen.queryByText('How often')).toBeNull()
    expect(screen.queryByText('From where')).toBeNull()
    expect(submit()).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Nightly backup' } })
    fireEvent.click(document.getElementById('check-ping') as HTMLElement)
    fireEvent.click(screen.getByRole('option', { name: 'Every hour' }))
    fireEvent.click(document.getElementById('check-late') as HTMLElement)
    fireEvent.click(screen.getByRole('option', { name: '1 hour' }))
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(created).toHaveBeenCalledWith('site-1', {
      name: 'Nightly backup', kind: 'heartbeat', url: '', config: { grace: 3600 }, places: ['gva'], check_interval_seconds: 3600,
      heartbeat_token: token(1),
    })
  })

  it('opens on a daily ping that may be 15 minutes late, and a free plan may add it', async () => {
    created.mockResolvedValue({ ...MONITOR, id: 'new', kind: 'heartbeat' })
    const onSaved = open({ planMinInterval: 300 })
    fireEvent.click(screen.getByRole('radio', { name: /^Heartbeat/ }))
    expect(document.getElementById('check-ping')?.textContent).toContain('Every day')
    expect(document.getElementById('check-late')?.textContent).toContain('15 minutes')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Nightly backup' } })
    expect(document.querySelector('[data-form-limit]')).toBeNull()
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(created).toHaveBeenCalledWith('site-1', expect.objectContaining({ check_interval_seconds: 86400, config: { grace: 900 } }))
  })

  // MUST FAIL ON: a taken address kept on screen (the job would be set up with another check's address); the server's
  // "Open the form again" while the popup already made a new one.
  it('makes a new address when the server says the token is taken, and asks to copy it again', async () => {
    created.mockRejectedValueOnce(new ApiError('taken', 409, { error: 'That heartbeat address is taken. Open the form again for a new one.', field: 'heartbeat_token' }))
    created.mockResolvedValueOnce({ ...MONITOR, id: 'new', kind: 'heartbeat' })
    const onSaved = open()
    fireEvent.click(screen.getByRole('radio', { name: /^Heartbeat/ }))
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Nightly backup' } })
    fireEvent.click(submit())
    await waitFor(() => expect(screen.getByText('That address was taken. Here is a new one: copy it again, then save.')).toBeTruthy())
    expect(address()).toBe(`https://pulse-api.test/heartbeat/${token(2)}`)
    expect(screen.queryByText(/Open the form again/)).toBeNull()
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(created).toHaveBeenLastCalledWith('site-1', expect.objectContaining({ heartbeat_token: token(2) }))
  })

  it('says Copied only once the clipboard took the address', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    open()
    fireEvent.click(screen.getByRole('radio', { name: /^Heartbeat/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy the address' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Copy the address' }).textContent).toBe('Copied'))
    expect(writeText).toHaveBeenCalledWith(`https://pulse-api.test/heartbeat/${token(1)}`)
    writeText.mockRejectedValue(new Error('denied'))
    fireEvent.click(screen.getByRole('radio', { name: /^Page/ }))
    fireEvent.click(screen.getByRole('radio', { name: /^Heartbeat/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy the address' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('button', { name: 'Copy the address' }).textContent).toBe('Copy')
  })

  it('holds a heartbeat\'s address and timing on edit and sends its own token back', async () => {
    const beat = { ...MONITOR, kind: 'heartbeat', url: '', check_interval_seconds: 3600, config: { grace: 300 }, heartbeat_token: 'f'.repeat(32) }
    updated.mockResolvedValue(beat)
    const onSaved = open({ editing: beat })
    expect(address()).toBe(`https://pulse-api.test/heartbeat/${'f'.repeat(32)}`)
    expect(document.getElementById('check-ping')?.textContent).toContain('Every hour')
    expect(document.getElementById('check-late')?.textContent).toContain('5 minutes')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(updated).toHaveBeenCalledWith('site-1', 'm1', expect.objectContaining({
      kind: 'heartbeat', url: '', config: { grace: 300 }, check_interval_seconds: 3600, heartbeat_token: 'f'.repeat(32),
    }))
  })
})

describe('the edit', () => {
  it('holds the check, says Save, and sends the whole check, keeping what it does not show', async () => {
    updated.mockResolvedValue(MONITOR)
    const onSaved = open({ editing: MONITOR })
    expect(screen.getByRole('heading', { name: 'Edit check' })).toBeTruthy()
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Checkout')
    expect((screen.getByLabelText('Address') as HTMLInputElement).value).toBe('https://example.com/checkout')
    // Pause and Delete are on the page's actions line (R34), never in the popup.
    expect(screen.queryByRole('button', { name: /Delete|Pause/ })).toBeNull()
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Checkout page' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(updated).toHaveBeenCalledWith('site-1', 'm1', {
      name: 'Checkout page', kind: 'page', url: 'https://example.com/checkout', places: ['gva'], check_interval_seconds: 900,
      expected_status_code: 204, timeout_seconds: 10, enabled: false,
    })
  })

  it("keeps a check's kind: Edit check shows no kind tiles, and the kind goes back as it was", async () => {
    updated.mockResolvedValue(MONITOR)
    const onSaved = open({ editing: { ...MONITOR, kind: 'keyword', config: { word: 'Pay now' } } })
    expect(screen.queryByRole('radiogroup', { name: 'What to check' })).toBeNull()
    expect(document.querySelector('[data-form-kind]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(updated).toHaveBeenCalledWith('site-1', 'm1', expect.objectContaining({ kind: 'keyword', config: { word: 'Pay now' } }))
  })
})

describe("a domain's expiry", () => {
  // MUST FAIL ON: a domain check sent without its warning, or with the plan's interval (the server reads it once a day);
  // a free plan's interval limit shown for it; the how often and from where card offered for it.
  it('asks a domain and when to warn, says it is read once a day, and sends its warning and a daily read', async () => {
    created.mockResolvedValue({ ...MONITOR, id: 'new', kind: 'expiry', url: 'example.com', config: { warn: 30 }, check_interval_seconds: 86400 })
    const onSaved = open({ planMinInterval: 300 })
    fireEvent.click(screen.getByRole('radio', { name: /^Domain expiry/ }))
    expect(screen.getByRole('radio', { name: /^Domain expiry/ }).textContent).toContain('Warns you before the domain lapses.')
    expect(document.querySelector('[data-form-card="where"]')?.textContent).toBe("Pulse reads the domain's expiry date once a day.")
    expect(screen.queryByText('How often')).toBeNull()
    expect(screen.queryByText('From where')).toBeNull()
    expect(document.getElementById('check-warn')?.textContent).toContain('14 days before')
    expect((screen.getByLabelText('Domain') as HTMLInputElement).placeholder).toBe('example.com')
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Domain' } })
    fireEvent.change(screen.getByLabelText('Domain'), { target: { value: 'example.com' } })
    fireEvent.click(document.getElementById('check-warn') as HTMLElement)
    fireEvent.click(screen.getByRole('option', { name: '30 days before' }))
    expect(document.querySelector('[data-form-limit]')).toBeNull()
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(created).toHaveBeenCalledWith('site-1', { name: 'Domain', kind: 'expiry', url: 'example.com', config: { warn: 30 }, places: ['gva'], check_interval_seconds: 86400 })
  })

  it("holds a domain check's warning on edit, and shows the server's refusal of the domain under it", async () => {
    updated.mockRejectedValue(new ApiError('refused', 422, { error: 'Enter a registered domain, such as example.com.', field: 'url' }))
    open({ editing: { ...MONITOR, kind: 'expiry', url: 'example.com', config: { warn: 7 }, check_interval_seconds: 86400 } })
    expect(document.getElementById('check-warn')?.textContent).toContain('7 days before')
    fireEvent.change(screen.getByLabelText('Domain'), { target: { value: 'co.uk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.getByText('Enter a registered domain, such as example.com.')).toBeTruthy())
    expect(updated).toHaveBeenCalledWith('site-1', 'm1', expect.objectContaining({ kind: 'expiry', url: 'co.uk', config: { warn: 7 }, check_interval_seconds: 86400 }))
    expect(document.getElementById('check-address-error')).toBeTruthy()
  })
})

// The Alerts part (phase 7; round 6's card, R47's lines, R48). What this pins:
//   - it opens as round 6 drew it (email to the team, no destination) and saves nothing when nothing changed;
//   - a destination switched on needs an address it takes, said in R47's words under its field before anything is
//     saved; a good one is saved after the check, with the email choice;
//   - an edit reads the check's alerts, holds them, keeps another member's "Only me" as "Another member" (R48), shows a
//     saved webhook's secret, and tests a saved destination with R47's answer lines;
//   - alerts refused after a new check was added keep the popup open on that check, so a second Save changes it;
//   - a save that made a new webhook (a secret the popup has not shown) asks the page to keep the popup open on the
//     check (R52), on an add and on an edit; any other save closes it, a webhook whose secret stayed the same included;
//   - a domain's expiry has no Alerts part, and alerts that could not be read are said and left alone.
const toggle = (name: string) => fireEvent.click(screen.getByRole('switch', { name }))
const alertsLine = () => document.querySelector('[data-form-card="alerts"] > p:last-child')?.textContent

describe('the alerts part', () => {
  it('opens with the team emailed and no destination, then saves a Slack destination after the check', async () => {
    created.mockResolvedValue({ ...MONITOR, id: 'new' })
    const onSaved = open()
    expect(screen.getByRole('switch', { name: 'Email' }).getAttribute('aria-checked')).toBe('true')
    expect(document.getElementById('alert-email-who')?.textContent).toContain('Everyone on the team')
    for (const n of ['Slack', 'Discord', 'Webhook']) expect(screen.getByRole('switch', { name: n }).getAttribute('aria-checked')).toBe('false')
    expect(alertsLine()).toBe('Pulse alerts once when a check goes down and once when it comes back up.')
    fill('Checkout', 'https://example.com/checkout')
    toggle('Slack')
    fireEvent.change(screen.getByLabelText('Slack webhook address'), { target: { value: 'https://evil.example/hook' } })
    fireEvent.click(submit())
    await waitFor(() => expect(screen.getByText('Use a Slack webhook address. It starts with https://hooks.slack.com/.')).toBeTruthy())
    expect(created).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Slack webhook address'), { target: { value: ' https://hooks.slack.com/services/T/B/x ' } })
    toggle('Email')
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(alertsSaved).toHaveBeenCalledWith('site-1', 'new', { email: 'off', slack: { on: true, address: 'https://hooks.slack.com/services/T/B/x' } })
    // No new webhook: the popup closes as before.
    expect(onSaved.mock.calls[0]).toHaveLength(1)
    // A new check has nothing saved to test.
    expect(screen.queryByRole('button', { name: 'Send a test' })).toBeNull()
  })

  it("holds an edited check's alerts, keeps another member's Only me, shows the webhook's secret and tests a destination", async () => {
    alertsRead.mockResolvedValue({
      email: 'member',
      slack: { on: true, address: 'https://hooks.slack.com/services/T/B/x', off_reason: null, last_status: 200, last_sent_at: null },
      discord: null,
      webhook: { on: true, address: 'https://hooks.example.com/pulse', secret: 'pulse_whsec_abc', off_reason: null, last_status: null, last_sent_at: null },
    })
    updated.mockResolvedValue(MONITOR)
    const onSaved = open({ editing: MONITOR })
    await waitFor(() => expect((screen.getByLabelText('Slack webhook address') as HTMLInputElement).value).toBe('https://hooks.slack.com/services/T/B/x'))
    expect(alertsRead).toHaveBeenCalledWith('site-1', 'm1')
    expect(document.getElementById('alert-email-who')?.textContent).toContain('Another member')
    expect(screen.getByText('Pulse signs every call with this secret.')).toBeTruthy()
    expect(screen.getByText('pulse_whsec_abc')).toBeTruthy()

    alertTested.mockResolvedValueOnce({ reached: true, sent: true, status: 200 })
    fireEvent.click(screen.getAllByRole('button', { name: 'Send a test' })[0])
    await waitFor(() => expect(screen.getByText('Pulse sent it. Slack answered 200.')).toBeTruthy())
    expect(alertTested).toHaveBeenCalledWith('site-1', 'm1', 'slack', undefined)
    alertTested.mockResolvedValueOnce({ reached: true, sent: false, status: 404 })
    fireEvent.click(screen.getAllByRole('button', { name: 'Send a test' })[1])
    await waitFor(() => expect(screen.getByText('Webhook did not take it: it answered 404.')).toBeTruthy())

    // Nothing changed: the check is saved, its alerts are not sent again, and the popup closes.
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(alertsSaved).not.toHaveBeenCalled()
    expect(onSaved.mock.calls[0]).toHaveLength(1)
  })

  it('asks the page to keep the popup open after a save that made a new webhook, so its secret shows (R52)', async () => {
    const hook = { on: true, address: 'https://hooks.example.com/pulse', secret: 'pulse_whsec_new', off_reason: null, last_status: null, last_sent_at: null }
    created.mockResolvedValue({ ...MONITOR, id: 'new' })
    alertsSaved.mockResolvedValue({ ...NO_ALERTS, webhook: hook })
    const onSaved = open()
    fill('Checkout', 'https://example.com/checkout')
    toggle('Webhook')
    fireEvent.change(screen.getByLabelText('Webhook address'), { target: { value: 'https://hooks.example.com/pulse' } })
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }), { keepOpen: true })
  })

  it('keeps the popup open when an edit adds a webhook, and closes it when a webhook keeps its secret (R52)', async () => {
    const hook = { on: true, address: 'https://hooks.example.com/pulse', secret: 'pulse_whsec_new', off_reason: null, last_status: null, last_sent_at: null }
    updated.mockResolvedValue(MONITOR)
    alertsSaved.mockResolvedValue({ ...NO_ALERTS, webhook: hook })
    const added = open({ editing: MONITOR })
    await waitFor(() => expect(alertsRead).toHaveBeenCalledWith('site-1', 'm1'))
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Webhook' })).toHaveProperty('disabled', false))
    toggle('Webhook')
    fireEvent.change(screen.getByLabelText('Webhook address'), { target: { value: 'https://hooks.example.com/pulse' } })
    fireEvent.click(submit())
    await waitFor(() => expect(added).toHaveBeenCalled())
    expect(added).toHaveBeenCalledWith(MONITOR, { keepOpen: true })
    cleanup()

    // A new address for a webhook that keeps its secret: nothing new to show, so the popup closes.
    alertsRead.mockResolvedValue({ ...NO_ALERTS, webhook: hook })
    alertsSaved.mockResolvedValue({ ...NO_ALERTS, webhook: { ...hook, address: 'https://hooks.example.com/pulse-2' } })
    const moved = open({ editing: MONITOR })
    await waitFor(() => expect((screen.getByLabelText('Webhook address') as HTMLInputElement).value).toBe('https://hooks.example.com/pulse'))
    fireEvent.change(screen.getByLabelText('Webhook address'), { target: { value: 'https://hooks.example.com/pulse-2' } })
    fireEvent.click(submit())
    await waitFor(() => expect(moved).toHaveBeenCalled())
    expect(alertsSaved).toHaveBeenLastCalledWith('site-1', 'm1', { webhook: { on: true, address: 'https://hooks.example.com/pulse-2' } })
    expect(moved.mock.calls[0]).toHaveLength(1)
  })

  it('says an address Pulse could not reach', async () => {
    alertsRead.mockResolvedValue({ ...NO_ALERTS, discord: { on: true, address: 'https://discord.com/api/webhooks/1/a', off_reason: null, last_status: null, last_sent_at: null } })
    alertTested.mockResolvedValue({ reached: false, sent: false, status: null })
    open({ editing: MONITOR })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Send a test' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Send a test' }))
    await waitFor(() => expect(screen.getByText('Pulse could not reach this address.')).toBeTruthy())
  })

  it('keeps the popup open on the added check when its alerts are refused, and a second Save changes that check', async () => {
    created.mockResolvedValue({ ...MONITOR, id: 'new' })
    updated.mockResolvedValue({ ...MONITOR, id: 'new' })
    alertsSaved.mockRejectedValueOnce(new ApiError('refused', 400, { field: 'webhook', error: 'Use an https address.' }))
    const onSaved = open()
    fill('Checkout', 'https://example.com/checkout')
    toggle('Webhook')
    fireEvent.change(screen.getByLabelText('Webhook address'), { target: { value: 'https://hooks.example.com/pulse' } })
    fireEvent.click(submit())
    await waitFor(() => expect(screen.getByText('Use an https address.')).toBeTruthy())
    expect(onSaved).not.toHaveBeenCalled()
    expect(submit().textContent).toBe('Save')
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(created).toHaveBeenCalledTimes(1)
    expect(updated).toHaveBeenCalledWith('site-1', 'new', expect.objectContaining({ name: 'Checkout' }))
    expect(alertsSaved).toHaveBeenCalledTimes(2)
  })

  it("has no alerts part for a domain's expiry", () => {
    open()
    fireEvent.click(screen.getByRole('radio', { name: /^Domain expiry/ }))
    expect(document.querySelector('[data-form-part="alerts"]')).toBeNull()
  })

  it('says when the alerts could not be read, and saves the check without them', async () => {
    alertsRead.mockRejectedValue(new Error('down'))
    updated.mockResolvedValue(MONITOR)
    const onSaved = open({ editing: MONITOR })
    await waitFor(() => expect(alertsLine()).toBe("Couldn't load the alerts. Try again in a moment."))
    expect(screen.getByRole('switch', { name: 'Slack' })).toHaveProperty('disabled', true)
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(alertsSaved).not.toHaveBeenCalled()
  })
})

describe('from where (phase 4, owner ruling R40)', () => {
  const BUSINESS = { planPlaces: ['gva', 'fra', 'lon', 'iad', 'sin'], planMaxPlaces: 3 }
  const ALL = ['gva', 'fra', 'lon', 'iad', 'sin']
  const place = (id: string) => document.querySelector(`[data-form-place="${id}"]`) as HTMLElement
  const pressed = () => ALL.map((id) => place(id).getAttribute('aria-pressed'))

  it('keeps what was typed when the page draws again with a new list of the same places', () => {
    const props = { open: true, onClose: () => {}, siteId: 'site-1', domain: 'example.com', planMinInterval: 60, onSaved: vi.fn(), planMaxPlaces: 3 }
    const { rerender } = render(<CheckDialog {...props} planPlaces={[...ALL]} />)
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Checkout' } })
    fireEvent.click(place('iad'))
    expect(pressed()).toEqual(['true', 'true', 'false', 'false', 'false'])
    // A background refresh of the page: the same places, in a new list.
    rerender(<CheckDialog {...props} planPlaces={[...ALL]} />)
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Checkout')
    expect(pressed()).toEqual(['true', 'true', 'false', 'false', 'false'])
  })

  it('starts a new check from Geneva, Frankfurt and Virginia on Business, and sends the places in round 6\'s order', async () => {
    created.mockResolvedValue({ ...MONITOR, id: 'new' })
    const onSaved = open(BUSINESS)
    expect(pressed()).toEqual(['true', 'true', 'false', 'true', 'false'])
    expect(screen.getByText('An outage counts when at least two of the three places see it.')).toBeTruthy()
    fireEvent.click(place('fra'))
    fireEvent.click(place('lon'))
    expect(pressed()).toEqual(['true', 'false', 'true', 'true', 'false'])
    fill('Checkout', 'https://example.com/checkout')
    fireEvent.click(submit())
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(created).toHaveBeenCalledWith('site-1', expect.objectContaining({ places: ['gva', 'lon', 'iad'] }))
  })

  it('says a fourth place is past the limit, pointing at no plan, and never turns the last place off', () => {
    open(BUSINESS)
    fireEvent.click(place('sin'))
    expect(screen.getByText('A check runs from three places at most.')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'See plans' })).toBeNull()
    expect(place('sin').getAttribute('aria-pressed')).toBe('false')
    for (const id of ['fra', 'iad', 'gva']) fireEvent.click(place(id))
    expect(pressed()).toEqual(['true', 'false', 'false', 'false', 'false'])
    expect(screen.queryByText('A check runs from three places at most.')).toBeNull()
    expect(screen.getByText('With one place, an outage counts when that place sees it.')).toBeTruthy()
  })

  it('says a free plan checks from Geneva when another place is pressed, with the way to the plans', () => {
    open({ planMinInterval: 300, planPlaces: ['gva'], planMaxPlaces: 1 })
    expect(pressed()).toEqual(['true', 'false', 'false', 'false', 'false'])
    fireEvent.click(place('fra'))
    expect(screen.getByText('Your plan checks from Geneva. Upgrade to check from up to three of five places.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'See plans' }).getAttribute('href')).toBe('/switch')
    expect(place('fra').getAttribute('aria-pressed')).toBe('false')
  })

  it('keeps an edited check\'s own places and sends them back', async () => {
    updated.mockResolvedValue({ ...MONITOR, places: ['gva', 'sin'] })
    const onSaved = open({ ...BUSINESS, editing: { ...MONITOR, places: ['gva', 'sin'] } })
    expect(pressed()).toEqual(['true', 'false', 'false', 'false', 'true'])
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(updated).toHaveBeenCalledWith('site-1', 'm1', expect.objectContaining({ places: ['gva', 'sin'] }))
  })
})
