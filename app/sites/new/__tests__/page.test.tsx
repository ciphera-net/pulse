import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

// /sites/new chooses its page by the setup flow's beta (R3): the new page for the beta's teams (part 5), today's page
// for every other team, and today's page while the team's betas are not known, so nobody is left without a way to add
// a site. The two pages are tested in their own files (components/setup-flow/__tests__/AddSite.test.tsx, classic.test.tsx).

let flag: boolean | null = null
vi.mock('@/lib/features', () => ({ useFeature: (f: string) => (f === 'setup-flow' ? flag : false) }))
vi.mock('@/components/setup-flow/AddSite', () => ({ AddSitePage: () => <div data-page="new" /> }))
vi.mock('../classic', () => ({ default: () => <div data-page="classic" /> }))

import NewSitePage from '../page'

describe('/sites/new', () => {
  it.each([
    [true, 'new'],
    [false, 'classic'],
    [null, 'classic'],
  ] as const)('with the beta %s: the %s page', (on, page) => {
    flag = on
    const { container } = render(<NewSitePage />)
    expect(container.querySelector('[data-page]')?.getAttribute('data-page')).toBe(page)
  })
})
