'use client'

import { SetupFlowPage } from '@/components/setup-flow/SetupFlowPage'

/**
 * `/setup/install`: the setup flow, the question and then the setup screen (components/setup-flow, R3). The setup
 * layout leaves its rail and its narrow column out for the flow's own scene.
 */
export default function SetupInstallPage() {
  return <SetupFlowPage />
}
