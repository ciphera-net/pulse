import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { firstVisitGate, neverVisitedFrom, noVisitsLine, noVisitsNote, ADD_THE_SCRIPT, NO_VISITS_TITLE } from '../first-visit'

// ---------------------------------------------------------------------------
// The rule the pages share before a site's first visit, with the setup flow's beta (look E1): the dashboard's own
// "never had a visit" (never installed AND no day of history), and the note's words, verbatim from the round's board.
// ---------------------------------------------------------------------------

const WINDOW = { from: '2026-01-01', to: '2026-12-07' }

describe('neverVisitedFrom', () => {
  it('is the dashboard\'s rule: never installed and no day of history', () => {
    expect(neverVisitedFrom('never_installed', null)).toBe(true)
    expect(neverVisitedFrom('never_installed', WINDOW as never)).toBe(false)
    expect(neverVisitedFrom('active', null)).toBe(false)
    expect(neverVisitedFrom('stalled', null)).toBe(false)
  })

  it('is not known while either read is on its way', () => {
    expect(neverVisitedFrom(undefined, null)).toBeNull()
    expect(neverVisitedFrom('never_installed', undefined)).toBeNull()
  })
})

describe('firstVisitGate', () => {
  const never = { status: 'never_installed' as const, window: null, member: true }

  it('is closed without the beta, whatever the site', () => {
    expect(firstVisitGate({ beta: false, ...never })).toEqual({ before: false, pending: false, member: true })
  })

  it('opens with the beta before the first visit', () => {
    expect(firstVisitGate({ beta: true, ...never }).before).toBe(true)
  })

  it('holds while the window is on its way, and only then', () => {
    expect(firstVisitGate({ beta: true, ...never, window: undefined })).toMatchObject({ before: false, pending: true })
    expect(firstVisitGate({ beta: true, ...never, status: 'active', window: undefined })).toMatchObject({ before: false, pending: false })
  })

  it('never opens for a public reader, who is not served the install status', () => {
    expect(firstVisitGate({ beta: true, ...never, member: false })).toEqual({ before: false, pending: false, member: false })
  })
})

describe('the words', () => {
  it('says each page\'s line, the board\'s words exactly', () => {
    expect(NO_VISITS_TITLE).toBe('No visits yet')
    expect(ADD_THE_SCRIPT).toBe('Add the script')
    expect(noVisitsLine('pages', 'status.ciphera.net')).toBe('status.ciphera.net has not sent its first visit. Your pages are listed here by how often they are viewed.')
    expect(noVisitsLine('journeys', 'status.ciphera.net')).toBe('status.ciphera.net has not sent its first visit. Journeys appear here as visitors move through your site.')
    expect(noVisitsLine('visitors', 'status.ciphera.net')).toBe('status.ciphera.net has not sent its first visit. After it, you can choose whether visitors are listed here.')
    expect(noVisitsLine('analyst', 'status.ciphera.net')).toBe('status.ciphera.net has not sent its first visit. Analyst can answer questions about it from then on.')
  })

  it('gives a member "Add the script" to the site\'s dashboard, and a public reader the title and line alone', () => {
    const member = noVisitsNote('pages', { siteId: 's1', domain: 'example.com', member: true })
    expect(member.title).toBe('No visits yet')
    expect(member.action).toEqual({ label: 'Add the script', href: '/sites/s1' })
    const reader = noVisitsNote('pages', { siteId: 's1', domain: 'example.com', member: false })
    expect(reader.title).toBe('No visits yet')
    expect(reader.description).toBe(member.description)
    expect(reader.action).toBeUndefined()
  })

  it('draws each page\'s own icon', () => {
    const icons = (['pages', 'journeys', 'visitors', 'analyst'] as const).map((page) => {
      const { container } = render(<>{noVisitsNote(page, { siteId: 's', domain: 'd', member: true }).icon}</>)
      return container.innerHTML
    })
    expect(new Set(icons).size).toBe(4)
  })

  it('has no dash or curly quote in any word it draws', () => {
    const words = [NO_VISITS_TITLE, ADD_THE_SCRIPT, ...(['pages', 'journeys', 'visitors', 'analyst'] as const).map((p) => noVisitsLine(p, 'example.com'))]
    for (const w of words) expect(w).not.toMatch(/[\u2013\u2014\u2018\u2019\u201C\u201D]/)
  })
})
