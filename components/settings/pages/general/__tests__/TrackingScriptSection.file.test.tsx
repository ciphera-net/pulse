import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getIntegration } from '@/lib/integrations'
import { installPatch } from '@/lib/install-patch'
import { trackingScript } from '@/lib/tracking-script'

// Step 8 in Settings → General → Tracking script (R233: the same block as the setup's, the platform row's caption
// naming the file): only with the setup flow's beta, which the page passes as `fileSteps`. Without it the section is
// what it was. Every read is mocked; nothing reaches a server.
vi.mock('@/lib/auth/permissions', () => ({ useCan: () => true }))
vi.mock('@/lib/api/install-check', () => ({ getInstallCheck: vi.fn().mockResolvedValue({ status: 'none' }), startInstallCheck: vi.fn() }))
vi.mock('@/lib/swr/dashboard', () => ({
  useInstallStatus: () => ({ data: { install_status: 'never_installed' }, error: undefined, mutate: vi.fn() }),
  useIngestHealth: () => ({ data: undefined }),
}))
vi.mock('@/lib/api/sites', () => ({ setSiteFramework: vi.fn() }))
vi.mock('@/components/sites/PlatformPicker', () => ({ PlatformPicker: () => null }))
const toastSuccess = vi.fn()
vi.mock('@ciphera-net/facet', async () => ({
  ...(await vi.importActual<typeof import('@ciphera-net/facet')>('@ciphera-net/facet')),
  toast: { success: (m: string) => toastSuccess(m), error: vi.fn() },
}))

import { TrackingScriptSection } from '../TrackingScriptSection'

const KEY = '90a89df27dc1d0fd'

function mount(framework: string, fileSteps?: boolean) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <TrackingScriptSection siteId="s1" domain="example.com" siteKey={KEY} framework={framework} onFrameworkSaved={() => {}} fileSteps={fileSteps} />
    </SWRConfig>,
  )
}

const script = () => document.querySelector('[data-kit-script]') as HTMLElement
const caption = () => screen.getByText(/^Script on |^Pick your platform/).closest('[data-kit-row]')?.textContent ?? ''
const label = () => script().querySelector('.text-micro-label')!.textContent
const code = () => script().querySelector('pre')!.textContent

const writeText = vi.fn()
beforeEach(() => {
  toastSuccess.mockReset()
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

describe('without the beta', () => {
  it('shows the script as before, with nothing about a file or a patch', () => {
    mount('nextjs')
    expect(caption()).toContain('In app/layout.tsx')
    expect(label()).toBe('app/layout.tsx')
    expect(code()).toBe(trackingScript('example.com', getIntegration('nextjs'), KEY))
    expect(script().textContent).not.toContain('Download as a patch')
    expect(script().querySelector('[data-install-file]')).toBeNull()
  })
})

describe('with the beta', () => {
  it('Next.js: the lead with the floor, the src question, the file and its actions, the line and the link; the caption names the file', () => {
    mount('nextjs', true)
    expect(caption()).toContain('In instrumentation-client.js')
    const file = script().querySelector('[data-install-file]') as HTMLElement
    expect(within(file).getByText('Add this file to your project. It needs Next.js 15.3 or newer and adds the script only in a production build.')).toBeTruthy()
    const group = within(file).getByRole('radiogroup', { name: 'Does your project have a src folder?' })
    expect(group.querySelector('[aria-checked="true"]')!.textContent).toBe('No')
    expect(label()).toBe('instrumentation-client.js')
    expect(code()).toBe(installPatch('nextjs', 'example.com', KEY, 'no')!.text)
    const foot = file.querySelector('[data-copy-block-foot]') as HTMLElement
    expect([...foot.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Download as a patch', 'Copy the terminal command'])
    expect(file.textContent).toContain(
      "Apply the patch or paste the command in your site's folder. If your project already has instrumentation-client.ts or .js, add these lines to it instead.",
    )
    expect(within(file).getByRole('button', { name: 'Add the tag to your layout yourself' })).toBeTruthy()
    // The rest of the block is unchanged: the CSP directives still follow.
    expect(script().querySelector('[data-kit-csp]')).toBeTruthy()
  })

  it('moves the file, the caption and the actions to src/ with "Yes"', async () => {
    mount('nextjs', true)
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    expect(caption()).toContain('In src/instrumentation-client.js')
    expect(label()).toBe('src/instrumentation-client.js')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy the terminal command' }))
    })
    expect(writeText).toHaveBeenCalledWith(installPatch('nextjs', 'example.com', KEY, 'yes')!.command)
    expect(toastSuccess).toHaveBeenCalledWith('Command copied to clipboard')
  })

  it('opens the layout steps on request: the script as before, and the caption back on the layout', () => {
    mount('nextjs', true)
    fireEvent.click(screen.getByRole('button', { name: 'Add the tag to your layout yourself' }))
    expect(caption()).toContain('In app/layout.tsx')
    expect(code()).toBe(trackingScript('example.com', getIntegration('nextjs'), KEY))
    expect(script().querySelector('[data-install-file]')).toBeNull()
  })

  it('Docusaurus: the plugin first, then the file as the second way, with no layout link', () => {
    mount('docusaurus', true)
    const docusaurus = getIntegration('docusaurus')!
    expect(caption()).toContain('In Docusaurus plugin')
    const link = within(script()).getByRole('link', { name: docusaurus.snippet!.cta!.text })
    const file = script().querySelector('[data-install-file]') as HTMLElement
    expect(link.compareDocumentPosition(file) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(file.textContent).toContain(
      "If you'd rather not install the plugin, add this file instead. It needs Docusaurus 2.0 or newer and adds the script only in a production build.",
    )
    expect(label()).toBe('src/theme/Root.js')
    expect(within(file).queryByRole('button', { name: 'Add the tag to your layout yourself' })).toBeNull()
  })

  it.each(['react', 'wordpress', 'hugo', ''])('keeps the script as before for %s, with nothing about a patch', (framework) => {
    mount(framework, true)
    expect(script().querySelector('[data-install-file]')).toBeNull()
    expect(script().textContent).not.toContain('Download as a patch')
    expect(script().textContent).not.toContain('Add the tag to your layout yourself')
  })
})
