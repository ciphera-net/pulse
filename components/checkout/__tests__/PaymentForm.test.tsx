import type { ComponentProps } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const createCheckoutSession = vi.fn()
vi.mock('@/lib/api/billing', () => ({
  createCheckoutSession: (...args: unknown[]) => createCheckoutSession(...args),
}))
vi.mock('@/lib/cdn', () => ({ cdnUrl: (p: string) => p }))
const trackCheckoutStarted = vi.fn()
vi.mock('@/lib/welcomeAnalytics', () => ({
  trackCheckoutStarted: (...args: unknown[]) => trackCheckoutStarted(...args),
}))

import PaymentForm from '../PaymentForm'

function renderForm(overrides: Partial<ComponentProps<typeof PaymentForm>> = {}) {
  return render(
    <PaymentForm
      plan="team"
      interval="month"
      limit={10000}
      country="BE"
      vatId=""
      verifiedVatId=""
      businessName="Ciphera BV"
      address="Kerkstraat 1"
      city="Brussels"
      postalCode="1000"
      {...overrides}
    />,
  )
}

beforeEach(() => {
  createCheckoutSession.mockReset()
  trackCheckoutStarted.mockClear()
  // window.location.href assignment must not throw in jsdom.
  Object.defineProperty(window, 'location', { value: { href: '' }, writable: true })
})

describe('PaymentForm', () => {
  it('exposes a payment-method radiogroup with radio options', () => {
    renderForm()
    expect(screen.getByRole('radiogroup', { name: 'Payment method' })).toBeTruthy()
    const radios = screen.getAllByRole('radio')
    // SEPA is deliberately absent: Mollie rejects direct debit as a first payment.
    expect(radios.length).toBe(4)
    expect(screen.queryByRole('radio', { name: 'SEPA' })).toBeNull()
    // Roving tabindex: exactly one option is the tab stop before selection.
    expect(radios.filter((r) => r.getAttribute('tabindex') === '0').length).toBe(1)
  })

  it('refuses to submit an unverified, edited VAT ID', async () => {
    renderForm({ vatId: 'DE123456789', verifiedVatId: '' })
    fireEvent.click(screen.getByRole('radio', { name: 'Cards' }))
    fireEvent.click(screen.getByRole('button', { name: /Proceed to payment/i }))
    await waitFor(() =>
      expect(screen.getByText(/verify your VAT ID/i)).toBeTruthy(),
    )
    expect(createCheckoutSession).not.toHaveBeenCalled()
  })

  it('reports missing billing fields instead of submitting', async () => {
    const onMissingFields = vi.fn()
    renderForm({ city: '', postalCode: '', onMissingFields })
    fireEvent.click(screen.getByRole('radio', { name: 'Cards' }))
    fireEvent.click(screen.getByRole('button', { name: /Proceed to payment/i }))
    await waitFor(() => expect(onMissingFields).toHaveBeenCalledWith(['city', 'postal_code']))
    expect(screen.getByText(/Please fill in: city, postal code/i)).toBeTruthy()
    expect(createCheckoutSession).not.toHaveBeenCalled()
  })

  it('marks the selected method with aria-checked', () => {
    renderForm()
    const cards = screen.getByRole('radio', { name: 'Cards' })
    fireEvent.click(cards)
    expect(cards.getAttribute('aria-checked')).toBe('true')
  })

  it('only fires one checkout call on a rapid double submit', async () => {
    // A never-resolving promise keeps the request in flight so a second submit
    // would slip through if only React state guarded it.
    createCheckoutSession.mockReturnValue(new Promise(() => {}))
    renderForm()
    fireEvent.click(screen.getByRole('radio', { name: 'Cards' }))
    const submit = screen.getByRole('button', { name: /Proceed to payment/i })
    fireEvent.click(submit)
    fireEvent.click(submit)
    await waitFor(() => expect(createCheckoutSession).toHaveBeenCalledTimes(1))
  })
})

describe('PaymentForm for an offer (PUL-105)', () => {
  it('sends the offer and returns to Billing', async () => {
    createCheckoutSession.mockResolvedValue({ url: 'https://checkout.example/x' })
    renderForm({ plan: 'business', interval: 'year', limit: 250000, returnTo: 'billing', offerId: '6f1c2b3a-0000-4000-8000-000000000001' })
    fireEvent.click(screen.getByRole('radio', { name: 'Cards' }))
    fireEvent.click(screen.getByRole('button', { name: /Proceed to payment/i }))
    await waitFor(() => expect(createCheckoutSession).toHaveBeenCalledTimes(1))
    expect(createCheckoutSession.mock.calls[0][0]).toMatchObject({
      plan_id: 'business', interval: 'year', limit: 250000, return_to: 'billing', offer_id: '6f1c2b3a-0000-4000-8000-000000000001',
    })
  })

  it('sends no billing_email: invoices go to the team owner', async () => {
    createCheckoutSession.mockResolvedValue({ url: 'https://checkout.example/x' })
    renderForm()
    fireEvent.click(screen.getByRole('radio', { name: 'Cards' }))
    fireEvent.click(screen.getByRole('button', { name: /Proceed to payment/i }))
    await waitFor(() => expect(createCheckoutSession).toHaveBeenCalledTimes(1))
    expect(createCheckoutSession.mock.calls[0][0]).not.toHaveProperty('billing_email')
    expect(screen.queryByLabelText(/billing email/i)).toBeNull()
  })

  it('sends no offer_id for a checkout at the price list', async () => {
    createCheckoutSession.mockResolvedValue({ url: 'https://checkout.example/x' })
    renderForm()
    fireEvent.click(screen.getByRole('radio', { name: 'Cards' }))
    fireEvent.click(screen.getByRole('button', { name: /Proceed to payment/i }))
    await waitFor(() => expect(createCheckoutSession).toHaveBeenCalledTimes(1))
    expect(createCheckoutSession.mock.calls[0][0]).not.toHaveProperty('offer_id')
  })
})

describe('PaymentForm counts the checkout start', () => {
  const submit = async () => {
    fireEvent.click(screen.getByRole('radio', { name: 'Cards' }))
    fireEvent.click(screen.getByRole('button', { name: /Proceed to payment/i }))
  }

  it.each([
    [{}, 'setup'],
    [{ returnTo: 'setup' as const }, 'setup'],
    [{ returnTo: 'switch' as const }, 'switch'],
    [{ returnTo: 'billing' as const, offerId: '6f1c2b3a-0000-4000-8000-000000000001' }, 'offer'],
  ])('counts once, after the request succeeds, for %j as %s', async (props, from) => {
    createCheckoutSession.mockResolvedValue({ url: 'https://checkout.example/x' })
    renderForm(props)
    await submit()
    await waitFor(() => expect(trackCheckoutStarted).toHaveBeenCalledTimes(1))
    expect(trackCheckoutStarted).toHaveBeenCalledWith(from)
    expect(window.location.href).toBe('https://checkout.example/x')
  })

  it('counts nothing while the request is still open', async () => {
    createCheckoutSession.mockReturnValue(new Promise(() => {}))
    renderForm()
    await submit()
    await waitFor(() => expect(createCheckoutSession).toHaveBeenCalledTimes(1))
    expect(trackCheckoutStarted).not.toHaveBeenCalled()
  })

  it('counts nothing when the request fails', async () => {
    createCheckoutSession.mockRejectedValue(new Error('no'))
    renderForm()
    await submit()
    await screen.findByText('no')
    expect(trackCheckoutStarted).not.toHaveBeenCalled()
  })

  it('counts nothing when the form is refused before any request', async () => {
    renderForm({ businessName: '' })
    await submit()
    await screen.findByText(/Please fill in/)
    expect(createCheckoutSession).not.toHaveBeenCalled()
    expect(trackCheckoutStarted).not.toHaveBeenCalled()
  })
})
