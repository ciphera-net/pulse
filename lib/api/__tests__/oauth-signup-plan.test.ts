import { describe, it, expect, vi, beforeEach } from 'vitest'

// * A paid plan chosen on the pricing page travels to the sign-up page, so the page can name it (R261). The
// * dashboard's kickoff wrapper hands parsePlanQuery's values on to @ciphera-net/pulse-oauth (0.4.0), which puts
// * them on the sign-up URL as plan, interval and limit. The REAL package runs here: what is pinned is the URL the
// * browser is sent to, not a call into a mock.

vi.mock('../client', () => ({ ID_URL: 'https://id.ciphera.net' }))
const track = vi.fn()
vi.mock('@/lib/pulse', () => ({ track: (...a: unknown[]) => track(...a) }))

import { initiateOAuthFlow, initiateSignupFlow } from '../oauth'

const href = () => (window.location as unknown as { href: string }).href
const sentUrl = () => new URL(href())
const PLAN_KEYS = ['plan', 'interval', 'limit']

beforeEach(() => {
  localStorage.clear()
  track.mockClear()
  Object.defineProperty(window, 'location', {
    value: { origin: 'https://pulse.ciphera.net', href: '' },
    writable: true,
    configurable: true,
  })
})

describe('initiateSignupFlow with a plan chosen (the dashboard wrapper)', () => {
  it('carries the plan, its interval and its size at the end of the sign-up URL', async () => {
    await initiateSignupFlow(undefined, { plan: { plan: 'business', interval: 'year', limit: 100000 } })
    expect(sentUrl().origin + sentUrl().pathname).toBe('https://id.ciphera.net/signup')
    expect(href().endsWith('&code_challenge_method=S256&plan=business&interval=year&limit=100000')).toBe(true)
    expect(sentUrl().searchParams.get('redirect_uri')).toBe('https://pulse.ciphera.net/auth/callback')
    expect(track).toHaveBeenCalledWith('signup_flow_started')
  })

  it('carries a monthly choice the same way', async () => {
    await initiateSignupFlow(undefined, { plan: { plan: 'business', interval: 'month', limit: 10000000 } })
    expect(sentUrl().searchParams.get('interval')).toBe('month')
    expect(sentUrl().searchParams.get('limit')).toBe('10000000')
  })

  it('puts the plan after a site', async () => {
    await initiateSignupFlow('/auth/callback', { site: 'example.com', plan: { plan: 'business', interval: 'year', limit: 250000 } })
    expect([...sentUrl().searchParams.keys()].slice(-4)).toEqual(['site', ...PLAN_KEYS])
  })

  it('counts the page the sign-up started on beside the plan, and only the plan travels in the URL', async () => {
    await initiateSignupFlow(undefined, { from: 'start-plan', plan: { plan: 'business', interval: 'year', limit: 100000 } })
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith('signup_flow_started', { from: 'start-plan' })
    expect([...sentUrl().searchParams.keys()].slice(-3)).toEqual(PLAN_KEYS)
    expect(sentUrl().searchParams.has('from')).toBe(false)
  })

  it('carries nothing of a plan when none was chosen', async () => {
    await initiateSignupFlow()
    expect([...sentUrl().searchParams.keys()]).toEqual([
      'client_id', 'redirect_uri', 'response_type', 'state', 'code_challenge', 'code_challenge_method',
    ])
  })

  it('never puts a plan on the sign-in URL', async () => {
    await initiateOAuthFlow()
    expect(sentUrl().pathname).toBe('/login')
    for (const key of PLAN_KEYS) expect(sentUrl().searchParams.has(key)).toBe(false)
  })
})
