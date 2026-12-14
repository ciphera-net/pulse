// The phone's question in the Community Edition (since 10-12-2026): its server sends no email, so instead of "Email me
// the link" the sheet opens the phone's share menu with the link to this step, or copies the link where the browser
// has no share menu. Its build swaps the setup flow's seam for its community/ copy; this file does the same. The share
// menu and the clipboard are stubs: nothing leaves the test.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, within } from '@testing-library/react'
import { getIntegration } from '@/lib/integrations'

vi.mock('@/components/setup-flow/edition', async () => await import('@/community/components/setup-flow/edition'))
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span data-testid="favicon" /> }))
vi.mock('@/lib/api/site-address', () => ({ changeSiteAddress: vi.fn() }))
const toastSuccess = vi.fn()
const toastError = vi.fn()
vi.mock('@ciphera-net/facet', async () => ({
  ...(await vi.importActual<typeof import('@ciphera-net/facet')>('@ciphera-net/facet')),
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}))
// The email the Cloud sheet sends: never asked for here.
const sendSetupLink = vi.fn()
vi.mock('@/lib/api/setup-link', () => ({ sendSetupLink: (...a: unknown[]) => sendSetupLink(...a) }))
vi.mock('@/lib/auth/context', () => ({ useAuth: () => ({ user: { id: 'u1', email: 'sam@example.com' }, vaultState: 'open' }) }))

import { QuestionScreen } from '../screens'
import type { FlowSite } from '../data'
import type { SetupFlow } from '../state'
import { PHONE_SEND_BUTTON, SEND_LINE } from '../phone'

const SITE: FlowSite = { id: '11111111-0000-0000-0000-000000000001', domain: 'example.com', name: 'Example', siteKey: '0123456789abcdef' }
const nextjs = getIntegration('nextjs')!
const share = vi.fn()
const writeText = vi.fn()

function flowOf(): SetupFlow {
  return {
    route: null,
    setRoute: vi.fn(),
    platform: nextjs,
    detected: nextjs,
    setPlatform: vi.fn(),
    check: undefined,
    checking: false,
    look: vi.fn(),
    asked: false,
    nextLook: 42,
    limit: null,
    live: false,
    seen: { local: false, other: null },
  }
}

function phone() {
  const flow = flowOf()
  render(<QuestionScreen site={SITE} flow={flow} leave={vi.fn()} leaveLabel="Go to the dashboard" />)
  return { flow, sheet: document.querySelector('[data-question-phone]') as HTMLElement }
}
const stepLink = () => `${window.location.origin}/sites/${SITE.id}`
const button = (sheet: HTMLElement) => sheet.querySelector('[data-phone-send]') as HTMLButtonElement
const line = (sheet: HTMLElement) => sheet.querySelector('[data-phone-to]')
const press = async (el: Element) => {
  fireEvent.click(el)
  await act(async () => {})
}

function withShareMenu(present: boolean) {
  if (present) Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true })
  else delete (navigator as unknown as { share?: unknown }).share
}

beforeEach(() => {
  share.mockReset().mockResolvedValue(undefined)
  writeText.mockReset().mockResolvedValue(undefined)
  sendSetupLink.mockReset()
  toastSuccess.mockReset()
  toastError.mockReset()
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})
afterEach(() => {
  withShareMenu(false)
  cleanup()
})

describe('the phone sheet in the Community Edition, with a share menu', () => {
  it('offers to send the link to yourself, with the share icon and its line, and no email', () => {
    withShareMenu(true)
    const { sheet } = phone()
    const send = button(sheet)
    expect(send.textContent).toBe('Send the link to yourself')
    expect(send.querySelector('svg')).not.toBeNull()
    expect(line(sheet)?.textContent).toBe("Your phone's share menu opens. Then open the link on your computer.")
    expect(within(sheet).queryByText('Email me the link')).toBeNull()
    // The button and its line look as Cloud's do.
    for (const c of PHONE_SEND_BUTTON.split(' ')) expect(send.className).toContain(c)
    expect(line(sheet)?.className).toBe(SEND_LINE)
    // The three answers stay under it.
    expect(sheet.querySelectorAll('[data-phone-choice]')).toHaveLength(3)
  })

  it("opens the share menu with the address of this step, and nothing else happens", async () => {
    withShareMenu(true)
    const { sheet } = phone()
    await press(button(sheet))
    expect(share).toHaveBeenCalledWith({ url: stepLink() })
    expect(stepLink()).toMatch(/\/sites\/11111111-0000-0000-0000-000000000001$/)
    expect(sendSetupLink).not.toHaveBeenCalled()
    expect(writeText).not.toHaveBeenCalled()
    expect(toastSuccess).not.toHaveBeenCalled()
    expect(sheet.getAttribute('data-question-phone')).toBe('ask')
  })

  it('does nothing when the share menu is closed without sharing', async () => {
    withShareMenu(true)
    share.mockRejectedValue(Object.assign(new Error('Share canceled'), { name: 'AbortError' }))
    const { sheet } = phone()
    await press(button(sheet))
    expect(writeText).not.toHaveBeenCalled()
    expect(toastSuccess).not.toHaveBeenCalled()
    expect(toastError).not.toHaveBeenCalled()
  })

  it('copies the link instead when the share menu will not open', async () => {
    withShareMenu(true)
    share.mockRejectedValue(Object.assign(new Error('Not allowed'), { name: 'NotAllowedError' }))
    const { sheet } = phone()
    await press(button(sheet))
    expect(writeText).toHaveBeenCalledWith(stepLink())
    expect(toastSuccess).toHaveBeenCalledWith('Link copied')
  })
})

describe('the phone sheet in the Community Edition, without a share menu', () => {
  it('offers to copy the link, with its line', () => {
    withShareMenu(false)
    const { sheet } = phone()
    expect(button(sheet).textContent).toBe('Copy the link')
    expect(line(sheet)?.textContent).toBe('Then open it on your computer to add the script.')
  })

  it('copies the address of this step and says so', async () => {
    withShareMenu(false)
    const { sheet } = phone()
    await press(button(sheet))
    expect(writeText).toHaveBeenCalledWith(stepLink())
    expect(toastSuccess).toHaveBeenCalledWith('Link copied')
    expect(sendSetupLink).not.toHaveBeenCalled()
  })

  it('says a refused copy', async () => {
    withShareMenu(false)
    writeText.mockRejectedValue(new Error('denied'))
    const { sheet } = phone()
    await press(button(sheet))
    expect(toastError).toHaveBeenCalledWith("Couldn't copy the link. Try again.")
    expect(toastSuccess).not.toHaveBeenCalled()
  })
})
