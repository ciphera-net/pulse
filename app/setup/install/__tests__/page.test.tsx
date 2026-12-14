import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

// `/setup/install` is the setup flow (R3). The flow has its own tests: components/setup-flow/__tests__.
vi.mock('@/components/setup-flow/SetupFlowPage', () => ({ SetupFlowPage: () => <div data-testid="setup-flow" /> }))

import SetupInstallPage from '../page'

describe('SetupInstallPage', () => {
  it('draws the setup flow', () => {
    render(<SetupInstallPage />)
    expect(screen.getByTestId('setup-flow')).toBeTruthy()
  })
})
