import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PaymentReturnSheet, type PaymentReturnView } from '../PaymentReturn'

// The payment's return as the sheet (R132; words R139, the failed payment's R108). The page's own tests
// (app/setup/done/__tests__/page.test.tsx) walk the poll; these hold every state's words and actions.

const PLAN = { name: 'Business', limit: 100000, interval: 'year', priceCents: 19000, nextPayment: null }
const handlers = () => ({ onTryAgain: vi.fn(), onCheckAgain: vi.fn(), onNext: vi.fn() })
const draw = (view: PaymentReturnView, team: string | null = 'Northwind Studio') => {
  const h = handlers()
  const r = render(<PaymentReturnSheet view={view} team={team} {...h} />)
  return { ...r, ...h }
}
const textOf = (el: HTMLElement) => (el.textContent ?? '').replace(/\s+/g, ' ').trim()

describe('PaymentReturnSheet', () => {
  it('confirming: the moving bar, the plan the return address named, and where to look if it takes long', () => {
    const { container } = draw({ kind: 'confirming', plan: PLAN })
    expect(screen.getByText('Confirming your payment')).toBeTruthy()
    expect(container.querySelector('[data-dot="busy"]')).toBeTruthy()
    expect(screen.getByText('Almost there')).toBeTruthy()
    expect(screen.getByText('Cards confirm in seconds, and a bank can take a minute. Your plan starts the moment the payment lands.')).toBeTruthy()
    expect(container.querySelector('[data-wait]')).toBeTruthy()
    const pane = container.querySelector('[data-paid-plan]') as HTMLElement
    expect(textOf(pane)).toBe('PlanBusinessEvents100,000 a monthPrice€190.00 a year, VAT included')
    const hint = container.querySelector('[data-payment-hint]') as HTMLElement
    expect(textOf(hint)).toBe("If this takes more than a few minutes, look in Billing. You won't be charged twice.")
    expect(screen.getByRole('link', { name: 'Billing' }).getAttribute('href')).toBe('/settings/organization/billing')
    // Nothing to press while it confirms.
    expect(screen.queryByRole('button')).toBeNull()
    // Every change of state is read out.
    expect(container.querySelector('[aria-live="polite"]')).toBeTruthy()
  })

  it('confirmed at the end of the setup: the team on its plan, the next payment, and the dashboard next', () => {
    const { container, onNext } = draw({ kind: 'confirmed', plan: { ...PLAN, nextPayment: '7 December 2027' }, next: { kind: 'dashboard', siteId: 's1' } })
    expect(screen.getByText('Payment confirmed')).toBeTruthy()
    expect(container.querySelector('[data-dot="good"]')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Northwind Studio is on Business')
    expect(screen.getByText('Your plan is active. The next payment is on 7 December 2027.')).toBeTruthy()
    expect(textOf(container.querySelector('[data-paid-plan]') as HTMLElement)).toContain('Next payment7 December 2027')
    fireEvent.click(screen.getByRole('button', { name: 'Open the dashboard' }))
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: 'View billing' }).getAttribute('href')).toBe('/settings/organization/billing')
  })

  it('confirmed before the setup ends: back to the setup, or add a site first', () => {
    const { unmount } = draw({ kind: 'confirmed', plan: { ...PLAN, nextPayment: '7 December 2027' }, next: { kind: 'setup' } })
    expect(screen.getByRole('button', { name: 'Back to the setup' })).toBeTruthy()
    unmount()
    draw({ kind: 'confirmed', plan: { ...PLAN, nextPayment: '7 December 2027' }, next: { kind: 'add-site' } })
    expect(screen.getByText('Your plan is active. Add your site next, so Pulse can start counting.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add your site' })).toBeTruthy()
  })

  it('confirmed with no date from the server, and with no team name read: says only what it knows', () => {
    draw({ kind: 'confirmed', plan: PLAN, next: { kind: 'dashboard', siteId: 's1' } }, null)
    expect(screen.getByText('Your plan is active.')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Your team is on Business')
  })

  it("failed: R108's words, the plan kept, and Try again", () => {
    const { container, onTryAgain } = draw({ kind: 'failed', plan: PLAN })
    expect(screen.getByText('Payment not taken')).toBeTruthy()
    expect(container.querySelector('[data-dot="bad"]')).toBeTruthy()
    expect(screen.getByText("Your payment didn't go through")).toBeTruthy()
    expect(
      screen.getByText("The payment was declined or cancelled, so your plan wasn't activated. Nothing has been charged. You can try again with the same or another payment method."),
    ).toBeTruthy()
    expect(container.querySelector('[data-paid-plan]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onTryAgain).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('link', { name: 'View billing' })).toBeTruthy()
  })

  it('not confirmed: its words, and Try again', () => {
    const { container, onTryAgain } = draw({ kind: 'unconfirmed', plan: null })
    expect(screen.getByText('Pulse is still waiting for an answer')).toBeTruthy()
    expect(container.querySelector('[data-dot="warn"]')).toBeTruthy()
    expect(screen.getByText("We couldn't confirm your payment")).toBeTruthy()
    expect(
      screen.getByText("If you cancelled or the payment failed, nothing was charged and you can try again. If you completed it, your plan starts by itself within a few minutes, and you won't be charged twice."),
    ).toBeTruthy()
    // No plan named by the return address: no pane, never a guessed plan.
    expect(container.querySelector('[data-paid-plan]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onTryAgain).toHaveBeenCalledTimes(1)
  })

  it("can't check: its words, and Check again", () => {
    const { onCheckAgain, onTryAgain } = draw({ kind: 'error', plan: PLAN })
    expect(screen.getByText("Pulse can't check right now")).toBeTruthy()
    expect(screen.getByText("We can't check your payment right now")).toBeTruthy()
    expect(screen.getByText("The problem is on our side. If you completed the payment, your plan starts by itself, and you won't be charged twice.")).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(onCheckAgain).toHaveBeenCalledTimes(1)
    expect(onTryAgain).not.toHaveBeenCalled()
  })

  it('a member who is not the owner: in the team, with nothing left to do (finding 9)', () => {
    const { container, onNext } = draw({ kind: 'member' })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("You're in Northwind Studio")
    expect(screen.getByText("Your account is ready. The team's sites are on the dashboard.")).toBeTruthy()
    expect(textOf(container)).not.toMatch(/step left/)
    fireEvent.click(screen.getByRole('button', { name: 'Open the dashboard' }))
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('writes no dash and no curly quote in any state', () => {
    const views: PaymentReturnView[] = [
      { kind: 'confirming', plan: PLAN },
      { kind: 'confirmed', plan: { ...PLAN, nextPayment: '7 December 2027' }, next: { kind: 'add-site' } },
      { kind: 'failed', plan: PLAN },
      { kind: 'unconfirmed', plan: PLAN },
      { kind: 'error', plan: PLAN },
      { kind: 'member' },
    ]
    for (const view of views) {
      const { container, unmount } = draw(view)
      expect(container.textContent).not.toMatch(/[–—‘’“”]/)
      unmount()
    }
  })
})
