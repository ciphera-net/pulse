import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

// `/setup/plan` is the plan sheet (R129 to R131). The sheet has its own tests:
// components/setup-flow/__tests__/PlanSheet.test.tsx.
vi.mock('@/components/setup-flow/PlanSheet', () => ({ PlanSheetPage: () => <div data-testid="plan-sheet" /> }))

import SetupPlanPage from '../page'

describe('SetupPlanPage', () => {
  it('draws the plan sheet', () => {
    render(<SetupPlanPage />)
    expect(screen.getByTestId('plan-sheet')).toBeTruthy()
  })
})
