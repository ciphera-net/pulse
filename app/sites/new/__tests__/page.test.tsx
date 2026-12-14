import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

// /sites/new is the add-site page (part 5), for every team. The page itself is tested in
// components/setup-flow/__tests__/AddSite.test.tsx.

vi.mock('@/components/setup-flow/AddSite', () => ({ AddSitePage: () => <div data-page="new" /> }))

import NewSitePage from '../page'

describe('/sites/new', () => {
  it('draws the add-site page', () => {
    const { container } = render(<NewSitePage />)
    expect(container.querySelector('[data-page]')?.getAttribute('data-page')).toBe('new')
  })
})
