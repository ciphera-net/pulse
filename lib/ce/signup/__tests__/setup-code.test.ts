/**
 * The setup code on the first run's own calls (security review F1; lib/ce/signup/setup-code.ts). What these pin:
 * - the code is read from the address's `code` only in the form the server takes (16 to 128 of [A-Za-z0-9_-]), so a
 *   cut or altered copy counts as no code;
 * - the look-up and the picture carry it in X-Pulse-Setup-Code, and send no such header without one;
 * - the look-up reads the server's refusal of the code (403, code `setup_code`) as its own answer, while any other 403
 *   stays "the site did not open" (owner ruling R9: never blocked by the look-up itself).
 * Every request goes to a fake fetch.
 */
import { describe, expect, it, vi } from 'vitest'
import { SETUP_CODE_HEADER, setupCodeFrom, setupCodeHeaders } from '../setup-code'
import { lookUpSite } from '../lookup'
import { askForPicture } from '../picture'
import { WORDS } from '../words'

const CODE = '0123456789abcdef0123456789abcdef'

function answering(status: number, body: unknown) {
  return vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  )
}

function headersOf(fetch: ReturnType<typeof answering>): Record<string, string> {
  return (fetch.mock.calls[0]?.[1]?.headers ?? {}) as Record<string, string>
}

describe('the setup code in the address', () => {
  it('is read from code= in the form the server takes', () => {
    expect(setupCodeFrom(new URLSearchParams(`code=${CODE}`))).toBe(CODE)
    expect(setupCodeFrom(new URLSearchParams('code=Abc-def_0123456789'))).toBe('Abc-def_0123456789')
    expect(setupCodeFrom(new URLSearchParams(`code=%20${CODE}%20`))).toBe(CODE)
  })

  it.each([
    ['no code', ''],
    ['an empty code', 'code='],
    ['a cut copy', `code=${CODE.slice(0, 15)}`],
    ['too long', `code=${'a'.repeat(129)}`],
    ['a slash', 'code=abcdefghijklmnop/q'],
    ['a question mark', 'code=abcdefghijklmnop%3Fq'],
  ])('is no code at all for %s', (_name, query) => {
    expect(setupCodeFrom(new URLSearchParams(query))).toBeNull()
  })

  it('travels in one header, and in none without a code', () => {
    expect(SETUP_CODE_HEADER).toBe('X-Pulse-Setup-Code')
    expect(setupCodeHeaders(CODE)).toEqual({ 'X-Pulse-Setup-Code': CODE })
    expect(setupCodeHeaders(null)).toEqual({})
    expect(setupCodeHeaders(undefined)).toEqual({})
  })

  it('has the sentence the owner ruled for a page without it', () => {
    expect(WORDS.setupCode).toBe(
      "To create the first account, open the address setup.sh printed. It is also in the server's log.",
    )
  })
})

describe('the site look-up with the setup code', () => {
  it('sends the code with the look-up', async () => {
    const fetch = answering(200, { status: 'found', host: 'example.com', name: 'Example' })
    const answer = await lookUpSite('example.com', { fetch, setupCode: CODE })
    expect(answer.status).toBe('found')
    expect(headersOf(fetch)).toMatchObject({ 'Content-Type': 'application/json', 'X-Pulse-Setup-Code': CODE })
  })

  it('sends no code header without a code', async () => {
    const fetch = answering(200, { status: 'found', host: 'example.com' })
    await lookUpSite('example.com', { fetch })
    expect(headersOf(fetch)).not.toHaveProperty('X-Pulse-Setup-Code')
  })

  it('reads the refusal of the code as its own answer', async () => {
    const fetch = answering(403, { code: 'setup_code', error: WORDS.setupCode })
    expect(await lookUpSite('example.com', { fetch, setupCode: CODE })).toEqual({ status: 'setup_code' })
  })

  it('keeps any other refusal a site that did not open', async () => {
    expect(await lookUpSite('example.com', { fetch: answering(403, { code: 'forbidden' }) })).toEqual({
      status: 'unreachable',
      host: 'example.com',
    })
    expect(await lookUpSite('example.com', { fetch: answering(403, 'not json at all') })).toEqual({
      status: 'unreachable',
      host: 'example.com',
    })
    expect(await lookUpSite('example', { fetch: answering(422, {}) })).toEqual({ status: 'invalid' })
  })
})

describe('the site picture with the setup code', () => {
  it('sends the code with each ask', async () => {
    const fetch = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 202 }))
    expect(await askForPicture('AAAAAAAAAAAAAAAAAAAAAA', { fetch, setupCode: CODE })).toEqual({ state: 'drawing' })
    expect((fetch.mock.calls[0]?.[1]?.headers ?? {}) as Record<string, string>).toMatchObject({ 'X-Pulse-Setup-Code': CODE })
  })
})
