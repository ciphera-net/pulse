import { describe, it, expect, vi, beforeEach } from 'vitest'

// * The dashboard's kickoff wrapper hands a site on to @ciphera-net/pulse-oauth (0.2.0), which
// * puts it on the sign-up URL when it is a bare host. The REAL package runs here: what is pinned
// * is the URL the browser is sent to, not a call into a mock.

vi.mock('../client', () => ({ ID_URL: 'https://id.ciphera.net' }))
const track = vi.fn()
vi.mock('@/lib/pulse', () => ({ track: (...a: unknown[]) => track(...a) }))

import { initiateOAuthFlow, initiateSignupFlow } from '../oauth'

function sentUrl(): URL {
  return new URL((window.location as unknown as { href: string }).href)
}

beforeEach(() => {
  localStorage.clear()
  track.mockClear()
  Object.defineProperty(window, 'location', {
    value: { origin: 'https://pulse.ciphera.net', href: '' },
    writable: true,
    configurable: true,
  })
})

describe('initiateSignupFlow (the dashboard wrapper)', () => {
  it('sends a site that is a bare host to the sign-up page', async () => {
    await initiateSignupFlow('/auth/callback', { site: 'example.com' })
    expect(sentUrl().origin + sentUrl().pathname).toBe('https://id.ciphera.net/signup')
    expect(sentUrl().searchParams.get('site')).toBe('example.com')
    expect(sentUrl().searchParams.get('client_id')).toBe('pulse-app')
    expect(sentUrl().searchParams.get('redirect_uri')).toBe('https://pulse.ciphera.net/auth/callback')
    expect(track).toHaveBeenCalledWith('signup_flow_started')
  })

  it('counts signup_flow_started with the page it started on, as a fixed word and never in the URL', async () => {
    await initiateSignupFlow('/auth/callback', { from: 'start-plan' })
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith('signup_flow_started', { from: 'start-plan' })
    expect(sentUrl().searchParams.has('from')).toBe(false)
  })

  it('counts signup_flow_started with no property when no page is named', async () => {
    await initiateSignupFlow()
    expect(track).toHaveBeenCalledWith('signup_flow_started')
  })

  it.each(['https://example.com', 'example.com/x', 'Example.com', 'example.com&client_id=other', ''])(
    'drops %j and still starts the sign-up',
    async (site) => {
      await initiateSignupFlow('/auth/callback', { site })
      expect(sentUrl().pathname).toBe('/signup')
      expect(sentUrl().searchParams.has('site')).toBe(false)
      expect(sentUrl().searchParams.get('client_id')).toBe('pulse-app')
    },
  )

  it('builds the same URL as before when no site is given', async () => {
    await initiateSignupFlow()
    expect([...sentUrl().searchParams.keys()]).toEqual([
      'client_id', 'redirect_uri', 'response_type', 'state', 'code_challenge', 'code_challenge_method',
    ])
  })

  it('never puts a site on the sign-in URL', async () => {
    await initiateOAuthFlow()
    expect(sentUrl().pathname).toBe('/login')
    expect(sentUrl().searchParams.has('site')).toBe(false)
  })
})
