import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { UptimeMonitor } from '@/lib/api/uptime'

// The Uptime module's add check popup and its edit (beta uptime-module; R15, round 14). What this pins:
//   - nothing is sent until the check has a name and an address;
//   - a plan's limit is said as a limit before the server has to (every minute on free), with the way to the plans;
//   - what the server refuses is shown where it belongs: under the field it names, or in the foot for the whole check,
//     a plan limit with the way to the plans;
//   - an edit sends the whole check, keeping what the popup does not show (its expected answer, timeout, places, and
//     whether it runs), and says Save;
//   - a word on a page and an API check (phase 2) take their text beside the address, send it as the check's settings,
//     send nothing until it is filled in, show the server's refusal under it, and an edit holds it.

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open }: { children: React.ReactNode; open: boolean }) => (open ? <div>{children}</div> : null),
  DialogContent: ({ children }: { children: React.ReactNode }) => <div data-testid="dialog-content">{children}</div>,
  DialogTitle: ({ children }: { children: React.ReactNode }) => <h2>{children}</h2>,
}))
vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }))

const created = vi.fn()
const updated = vi.fn()
vi.mock('@/lib/api/uptime', () => ({
  createUptimeCheck: (...args: unknown[]) => created(...args),
  updateUptimeCheck: (...args: unknown[]) => updated(...args),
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

beforeEach(() => {
  created.mockReset()
  updated.mockReset()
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
  it('offers the five kinds the checker runs, and a page check has no text field', () => {
    open()
    expect([...document.querySelectorAll('[data-form-kind]')].map((r) => r.getAttribute('data-form-kind'))).toEqual(['page', 'keyword', 'api', 'port', 'dns'])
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
    expect(screen.getByRole('radio', { name: /Word on a page/ }).getAttribute('aria-checked')).toBe('true')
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
})
