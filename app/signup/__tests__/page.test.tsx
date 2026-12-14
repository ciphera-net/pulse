import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, waitFor } from '@testing-library/react'

// * /signup sends the visitor on to the sign-up page at once. A link to it may name the site
// * the visitor already chose (`/signup?site=example.com`, the link Pulse emails to finish at a
// * computer); it rides along. The kickoff package decides whether the value is a host and
// * drops anything else (its own tests), so this page passes the parameter as it found it.

const initiateSignupFlow = vi.fn()
vi.mock('@/lib/api/oauth', () => ({
  initiateSignupFlow: (...a: unknown[]) => initiateSignupFlow(...a),
}))
vi.mock('@/lib/cdn', () => ({ cdnUrl: (p: string) => p }))
vi.mock('@ciphera-net/facet', () => ({
  LoadingOverlay: ({ title }: { title: string }) => <p>{title}</p>,
}))

import SignupPage from '../page'

function visit(search: string) {
  Object.defineProperty(window, 'location', {
    value: { origin: 'https://pulse.ciphera.net', search, href: `https://pulse.ciphera.net/signup${search}` },
    writable: true,
    configurable: true,
  })
}

beforeEach(() => initiateSignupFlow.mockClear())

describe('/signup', () => {
  it('starts the sign-up at once, with no site when the link names none', async () => {
    visit('')
    render(<SignupPage />)
    await waitFor(() => expect(initiateSignupFlow).toHaveBeenCalledTimes(1))
    expect(initiateSignupFlow).toHaveBeenCalledWith('/auth/callback', { site: undefined, from: 'signup' })
  })

  it('carries the site a link names', async () => {
    visit('?site=example.com')
    render(<SignupPage />)
    await waitFor(() => expect(initiateSignupFlow).toHaveBeenCalledWith('/auth/callback', { site: 'example.com', from: 'signup' }))
  })

  it('reads only the site: no other parameter of the link travels', async () => {
    visit('?site=example.com&redirect_uri=https%3A%2F%2Fevil.example&client_id=other')
    render(<SignupPage />)
    await waitFor(() => expect(initiateSignupFlow).toHaveBeenCalledTimes(1))
    expect(initiateSignupFlow).toHaveBeenCalledWith('/auth/callback', { site: 'example.com', from: 'signup' })
  })
})
