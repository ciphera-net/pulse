/**
 * A funnel save numbers its steps by their place in the list (16-12-2026). The editors build steps without `order`, and
 * the server refuses a save whose steps are not numbered 0, 1, 2, … ("steps must have sequential order"), which the
 * new editor showed as "Couldn't save the funnel. Try again." on every save. The preview always numbered its steps, so
 * it passed with the same steps the save was refused for. Fetch is stubbed: no request leaves the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@ciphera-net/facet', () => ({
  authMessageFromStatus: (status: number) => `Error ${status}`,
  AUTH_ERROR_MESSAGES: { NETWORK: 'Network error, please try again.' },
  toast: { error: vi.fn(), success: vi.fn() },
}))

const client = await import('../client')
const { createFunnel, updateFunnel, previewFunnel, numberedSteps } = await import('../funnels')

// As the new editor builds them (components/funnels/deck/editor.ts apiStepOf): no `order`.
const STEPS = [
  { name: 'Pricing', category: 'page' as const, type: 'exact', value: '/pricing' },
  { name: 'Signed up', category: 'event' as const, type: 'exact', value: 'signup', property_filters: [{ key: 'plan', operator: 'is' as const, value: 'pro' }] },
  { name: 'Docs', category: 'page' as const, type: 'contains', value: '/docs/' },
]
const NUMBERED = STEPS.map((s, i) => ({ ...s, order: i }))

let realFetch: typeof fetch
let sent: { url: string; method?: string; body: unknown }[] = []

beforeEach(() => {
  client.markTeamResolved()
  realFetch = global.fetch
  sent = []
  global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    return new Response(JSON.stringify({ id: 'funnel-1', steps: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as unknown as typeof fetch
})
afterEach(() => {
  global.fetch = realFetch
})

describe('numberedSteps', () => {
  it("numbers each step by its place in the list, whatever order it carried", () => {
    expect(numberedSteps(STEPS)).toEqual(NUMBERED)
    // A step that already carries an order (the old editor sends one) is numbered by its place all the same.
    const carried = [{ ...STEPS[1], order: 5 }, { ...STEPS[0], order: 0 }]
    expect(numberedSteps(carried).map((s) => [s.value, s.order])).toEqual([['signup', 0], ['/pricing', 1]])
    expect(numberedSteps([])).toEqual([])
  })
})

describe("a funnel save sends each step's place as its order", () => {
  it('numbers the steps of a new funnel and keeps the rest of the body as it was', async () => {
    await createFunnel('site-1', { name: 'Pricing to signup', description: 'kept', steps: STEPS, visits: [] })
    expect(sent).toHaveLength(1)
    expect(sent[0].method).toBe('POST')
    expect(sent[0].url).toMatch(/\/sites\/site-1\/funnels$/)
    expect(sent[0].body).toEqual({ name: 'Pricing to signup', description: 'kept', visits: [], steps: NUMBERED })
  })

  it('numbers the steps of an edit, and an edit without visits still sends none (it keeps the funnel its own)', async () => {
    await updateFunnel('site-1', 'funnel-1', { name: 'Renamed', description: '', steps: [STEPS[2], STEPS[0]] })
    expect(sent).toHaveLength(1)
    expect(sent[0].method).toBe('PUT')
    expect(sent[0].url).toMatch(/\/sites\/site-1\/funnels\/funnel-1$/)
    expect(sent[0].body).toEqual({ name: 'Renamed', description: '', steps: [{ ...STEPS[2], order: 0 }, { ...STEPS[0], order: 1 }] })
    expect(sent[0].body).not.toHaveProperty('visits')
  })

  it('numbers the preview the same way, so a save and its preview send the same steps', async () => {
    await previewFunnel('site-1', STEPS, '2026-12-01', '2026-12-16')
    await createFunnel('site-1', { name: 'Same steps', description: '', steps: STEPS })
    const [preview, save] = sent.map((r) => (r.body as { steps: unknown }).steps)
    expect(preview).toEqual(NUMBERED)
    expect(save).toEqual(preview)
  })
})
