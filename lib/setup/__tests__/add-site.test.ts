import { describe, expect, it } from 'vitest'
import { BUSINESS_SITES, SITE_NAME_MAX, addable, limitLines, siteNameFor, typedHost, type Look } from '../add-site'
import type { SiteLookup } from '@/lib/api/site-lookup'

// The rules the add-site page draws by (part 5 of the setup flow). Never block (R9): every way the look can fail to
// happen still lets the person add the address, and only the server's own "no" stops the button.

const answer = (a: SiteLookup): Look => ({ kind: 'answer', typed: 'Example.com ', answer: a })
const found = (name: string | null): SiteLookup => ({
  add: 'ok',
  host: 'example.com',
  look: { status: 'found', name, platform: { id: 'nextjs', name: 'Next.js' }, final_host: null },
})

describe('typedHost', () => {
  it('is the typed address trimmed and in lower case', () => {
    expect(typedHost('  Example.COM ')).toBe('example.com')
  })
})

describe('siteNameFor', () => {
  it('is what the site calls itself, its white space tidied', () => {
    expect(siteNameFor('example.com', '  The   Example\n Shop ')).toBe('The Example Shop')
  })

  it('is the address when the site gave no name, or only white space', () => {
    expect(siteNameFor('example.com', null)).toBe('example.com')
    expect(siteNameFor('example.com', ' \n ')).toBe('example.com')
  })

  it('is cut to the form\'s limit', () => {
    expect(siteNameFor('example.com', 'x'.repeat(250))).toHaveLength(SITE_NAME_MAX)
  })
})

describe('addable', () => {
  it('nothing before an answer, or while looking', () => {
    expect(addable({ kind: 'idle' }, false)).toBeNull()
    expect(addable({ kind: 'looking', typed: 'example.com' }, true)).toBeNull()
  })

  it('a found site, with its own name', () => {
    expect(addable(answer(found('Example')), false)).toEqual({ host: 'example.com', name: 'Example' })
  })

  it('a site Pulse did not look at, at once: never a reason to stop (R9)', () => {
    const unchecked: SiteLookup = { add: 'ok', host: 'example.com', look: { status: 'unchecked', reason: 'busy' } }
    expect(addable(answer(unchecked), false)).toEqual({ host: 'example.com', name: 'example.com' })
  })

  it('an address Pulse could not open, once the person keeps it', () => {
    const unreachable: SiteLookup = { add: 'ok', host: 'new-shop.example', look: { status: 'unreachable' } }
    expect(addable(answer(unreachable), false)).toBeNull()
    expect(addable(answer(unreachable), true)).toEqual({ host: 'new-shop.example', name: 'new-shop.example' })
  })

  it('a look-up that did not answer, once the person keeps the address as typed', () => {
    expect(addable({ kind: 'failed', typed: ' Example.com' }, false)).toBeNull()
    expect(addable({ kind: 'failed', typed: ' Example.com' }, true)).toEqual({ host: 'example.com', name: 'example.com' })
  })

  it('never what the server says no to, kept or not', () => {
    const refusals: SiteLookup[] = [
      { add: 'invalid' },
      { add: 'yours', host: 'example.com', site_id: 's1' },
      { add: 'pending_deletion', host: 'example.com' },
      { add: 'taken', host: 'example.com' },
      { add: 'limit', host: 'example.com', limit: { sites: 5, agreed: false } },
    ]
    for (const r of refusals) {
      expect(addable(answer(r), false), r.add).toBeNull()
      expect(addable(answer(r), true), r.add).toBeNull()
    }
  })
})

describe('limitLines', () => {
  it('names Business to a team below its count', () => {
    expect(limitLines({ sites: 5, agreed: false }, 'AGREED')).toEqual({
      lead: 'Your plan covers 5 sites, and they are all in use.',
      more: `Business covers ${BUSINESS_SITES} sites.`,
    })
  })

  it('never names a plan the team is already on', () => {
    expect(limitLines({ sites: 25, agreed: false }, 'AGREED').more).toBeNull()
  })

  it('says one site in the singular', () => {
    expect(limitLines({ sites: 1, agreed: false }, 'AGREED').lead).toBe('Your plan covers 1 site, and it is in use.')
  })

  it('an agreed offer gets its own words, and no plan', () => {
    expect(limitLines({ sites: 12, agreed: true }, 'AGREED')).toEqual({ lead: 'AGREED', more: null })
  })
})
