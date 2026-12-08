import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import type { UptimeMonitor } from '@/lib/api/uptime'

// The Uptime module's add check popup and its edit (beta uptime-module; R15, round 14). What this pins:
//   - nothing is sent until the check has a name and an address;
//   - a plan's limit is said as a limit before the server has to (every minute on free), with the way to the plans;
//   - what the server refuses is shown where it belongs: under the field it names, or in the foot for the whole check,
//     a plan limit with the way to the plans;
//   - an edit sends the whole check, keeping what the popup does not show (its expected answer, timeout, places, and
//     whether it runs), and says Save.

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
