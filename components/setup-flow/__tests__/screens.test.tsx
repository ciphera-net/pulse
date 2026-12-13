import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within, cleanup } from '@testing-library/react'
import { getIntegration } from '@/lib/integrations'
import { developerEmailHref } from '@/lib/setup/developer-email'
import type { InstallCheckState } from '@/lib/api/install-check'

// The setup flow's two screens (the flow plan, section 7.1), drawn from a SetupFlow made by hand: what each shows for
// a route, a platform, the check, the first visit, and what the other-address panel does with the address client.
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span data-testid="favicon" /> }))
const changeSiteAddress = vi.fn()
vi.mock('@/lib/api/site-address', () => ({ changeSiteAddress: (...a: unknown[]) => changeSiteAddress(...a) }))
const toastSuccess = vi.fn()
const toastError = vi.fn()
vi.mock('@ciphera-net/facet', async () => ({
  ...(await vi.importActual<typeof import('@ciphera-net/facet')>('@ciphera-net/facet')),
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}))
// The phone's question sends the link through the setup link client and names the person from the auth context.
const sendSetupLink = vi.fn()
vi.mock('@/lib/api/setup-link', () => ({ sendSetupLink: (...a: unknown[]) => sendSetupLink(...a) }))
type Auth = { user: { id: string; email: string } | null; vaultState: 'unknown' | 'open' | 'locked' }
let auth: Auth = { user: null, vaultState: 'unknown' }
vi.mock('@/lib/auth/context', () => ({ useAuth: () => auth }))

import { QuestionScreen, SetupScreen, choices, routeLine } from '../screens'
import { Seen, refusalLine } from '../routes'
import type { FlowSite } from '../data'
import type { Route, SetupFlow } from '../state'

const SITE: FlowSite = { id: '11111111-0000-0000-0000-000000000001', domain: 'example.com', name: 'Example', siteKey: '0123456789abcdef' }
const nextjs = getIntegration('nextjs')!
const wordpress = getIntegration('wordpress')!

function flowOf(over: Partial<SetupFlow> = {}): SetupFlow {
  return {
    route: 'self',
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
    ...over,
  }
}

function setup(flow: SetupFlow, over: Partial<Parameters<typeof SetupScreen>[0]> = {}) {
  const props = {
    site: SITE,
    flow,
    canEdit: true,
    preview: null,
    lookFailed: false,
    leave: vi.fn(),
    leaveLabel: 'Go to the dashboard',
    openLabel: 'Open the dashboard',
    onAddressChanged: vi.fn(),
    ...over,
  }
  render(<SetupScreen {...props} />)
  return props
}

beforeEach(() => {
  changeSiteAddress.mockReset()
  sendSetupLink.mockReset()
  auth = { user: { id: 'u1', email: 'sam@example.com' }, vaultState: 'open' }
  toastSuccess.mockReset()
  toastError.mockReset()
  try {
    localStorage.clear()
  } catch {
    // jsdom always has it
  }
})
afterEach(() => vi.useRealTimers())

describe('the question (R40)', () => {
  it('asks who adds Pulse to the site, with three answers in order, each with its icon, and the empty dashboard at the foot', () => {
    const flow = flowOf({ route: null })
    const leave = vi.fn()
    render(<QuestionScreen site={SITE} flow={flow} leave={leave} leaveLabel="Go to the dashboard" />)
    const wide = document.querySelector('[data-question]') as HTMLElement
    expect(within(wide).getByRole('heading', { level: 1 }).textContent).toBe('Who adds Pulse to example.com?')
    const answers = document.querySelectorAll('[data-route-choice]')
    expect([...answers].map((a) => a.getAttribute('data-route-choice'))).toEqual(['self', 'assistant', 'someone'])
    for (const a of answers) expect(a.querySelector('svg')).toBeTruthy()
    fireEvent.click(answers[1])
    expect(flow.setRoute).toHaveBeenCalledWith('assistant')
    const foot = screen.getByAltText('The dashboard before its first data') as HTMLImageElement
    expect(foot.getAttribute('src')).toMatch(/\/overhaul\/setup-flow-v1\/dashboard-skeleton\.webp$/)
    fireEvent.click(screen.getByRole('button', { name: 'Go to the dashboard' }))
    expect(leave).toHaveBeenCalledTimes(1)
  })
  it('words the third answer as an email', () => {
    expect(choices(null)[2]).toMatchObject({ route: 'someone', title: 'Someone else adds it', line: 'You get an email to send, with the script and a link to the guides.' })
  })
  it('names the platform in the first answer, and none when Pulse found none', () => {
    expect(choices(nextjs)[0].line).toContain('Next.js or another platform')
    expect(choices(null)[0].line).toBe('You get the steps for your platform. It takes about two minutes.')
  })
})

describe('the question on a phone (R58)', () => {
  const NBSP = '\u00a0'
  function phone(over: { flow?: SetupFlow; onLinkEmailed?: () => void } = {}) {
    const flow = over.flow ?? flowOf({ route: null })
    const onLinkEmailed = over.onLinkEmailed ?? vi.fn()
    const view = render(<QuestionScreen site={SITE} flow={flow} leave={vi.fn()} leaveLabel="Go to the dashboard" onLinkEmailed={onLinkEmailed} />)
    const sheet = () => document.querySelector('[data-question-phone]') as HTMLElement
    const rerender = () => view.rerender(<QuestionScreen site={SITE} flow={flow} leave={vi.fn()} leaveLabel="Go to the dashboard" onLinkEmailed={onLinkEmailed} />)
    return { flow, onLinkEmailed, sheet, rerender }
  }
  const title = (sheet: HTMLElement) => within(sheet).getByRole('heading', { level: 1 })
  const to = (sheet: HTMLElement) => sheet.querySelector('[data-phone-to]')?.textContent
  const fault = (sheet: HTMLElement) => sheet.querySelector('[data-phone-fault]')?.textContent
  const sendButton = (sheet: HTMLElement) => sheet.querySelector('[data-phone-send]') as HTMLButtonElement
  const againButton = (sheet: HTMLElement) => sheet.querySelector('[data-phone-again]') as HTMLButtonElement
  const press = async (el: Element) => {
    fireEvent.click(el)
    await act(async () => {})
  }

  it('stands in the wide sheet\'s place below sm, and the wide sheet in its place from sm up', () => {
    const { sheet } = phone()
    expect(sheet().className.split(' ')).toContain('sm:hidden')
    expect((document.querySelector('[data-question]') as HTMLElement).className.split(' ')).toContain('max-sm:hidden')
  })

  it('makes the header\'s way out a finger high on a phone, its padding taken back so its words stay where they were', () => {
    phone()
    const classes = (document.querySelector('[data-leave]') as HTMLElement).className.split(' ')
    expect(classes).toEqual(expect.arrayContaining(['max-sm:py-3', 'max-sm:-my-3']))
  })

  it('leads with the email, with one orange button, and keeps the three answers under it by their titles (R123)', () => {
    const { sheet } = phone()
    expect(title(sheet()).textContent).toBe('Finish on your computer')
    expect(sheet().textContent).toContain('Your account is ready. The last step is a script on your site, and that goes quicker on a computer.')
    expect(sendButton(sheet()).textContent).toBe('Email me the link')
    const orange = [...sheet().querySelectorAll('button')].filter((b) => b.className.split(' ').includes('bg-primary'))
    expect(orange).toEqual([sendButton(sheet())])
    expect(to(sheet())).toBe('It goes to sam@example.com.')
    const group = within(sheet()).getByRole('group', { name: 'Or go on here' })
    const rows = [...group.querySelectorAll('[data-phone-choice]')]
    expect(rows.map((r) => r.getAttribute('data-phone-choice'))).toEqual(['self', 'assistant', 'someone'])
    expect(rows.map((r) => r.textContent)).toEqual(['I add it myself', 'My AI assistant adds it', 'Someone else adds it'])
    for (const r of rows) expect(r.querySelector('svg')).toBeTruthy()
  })

  it.each(['self', 'assistant', 'someone'] as Route[])('an answer row (%s) sets the route, as the wide answers do', (route) => {
    const { flow, sheet } = phone()
    fireEvent.click(sheet().querySelector(`[data-phone-choice="${route}"]`) as HTMLElement)
    expect(flow.setRoute).toHaveBeenCalledTimes(1)
    expect(flow.setRoute).toHaveBeenCalledWith(route)
  })

  it('sends the link once, says where it went, counts it, and takes the focus to the new title', async () => {
    sendSetupLink.mockResolvedValue({ sent: true })
    const { sheet, onLinkEmailed } = phone()
    await press(sendButton(sheet()))
    expect(sendSetupLink).toHaveBeenCalledTimes(1)
    expect(sendSetupLink).toHaveBeenCalledWith(SITE.id)
    expect(onLinkEmailed).toHaveBeenCalledTimes(1)
    expect(sheet().getAttribute('data-question-phone')).toBe('sent')
    expect(title(sheet()).textContent).toBe('Check your inbox')
    expect(document.activeElement).toBe(title(sheet()))
    expect(to(sheet())).toBe('The link is on its way to sam@example.com. Open it on your computer and go on from there.')
    expect(againButton(sheet()).textContent).toBe('Send it again')
    expect(againButton(sheet()).disabled).toBe(false)
    expect(within(sheet()).getByRole('button', { name: 'Go on here' })).toBeTruthy()
    expect(sheet().querySelector('[data-phone-choice]')).toBeNull()
  })

  it('waits while the link is on its way: the button is busy and sends nothing twice', async () => {
    let answer: (v: unknown) => void = () => {}
    sendSetupLink.mockImplementation(() => new Promise((r) => (answer = r)))
    const { sheet } = phone()
    await press(sendButton(sheet()))
    expect(sendButton(sheet()).disabled).toBe(true)
    fireEvent.click(sendButton(sheet()))
    expect(sendSetupLink).toHaveBeenCalledTimes(1)
    await act(async () => answer({ sent: true }))
    expect(title(sheet()).textContent).toBe('Check your inbox')
  })

  it('"Send it again" sends once more, then says "Sent again" and sends no third', async () => {
    sendSetupLink.mockResolvedValue({ sent: true })
    const { sheet, onLinkEmailed } = phone()
    await press(sendButton(sheet()))
    let answer: (v: unknown) => void = () => {}
    sendSetupLink.mockImplementation(() => new Promise((r) => (answer = r)))
    await press(againButton(sheet()))
    // While it is on its way, the way back waits for it too.
    expect(againButton(sheet()).disabled).toBe(true)
    expect((within(sheet()).getByRole('button', { name: 'Go on here' }) as HTMLButtonElement).disabled).toBe(true)
    await act(async () => answer({ sent: true }))
    expect(sendSetupLink).toHaveBeenCalledTimes(2)
    expect(onLinkEmailed).toHaveBeenCalledTimes(2)
    expect(againButton(sheet()).textContent).toBe('Sent again')
    expect(againButton(sheet()).disabled).toBe(true)
    fireEvent.click(againButton(sheet()))
    expect(sendSetupLink).toHaveBeenCalledTimes(2)
    expect(title(sheet()).textContent).toBe('Check your inbox')
  })

  it.each([
    [1441, '25 minutes'],
    [61, '2 minutes'],
    [60, '1 minute'],
    [1, '1 minute'],
  ])('says the server\'s limit under the button, %i s to wait as "%s", and counts nothing', async (seconds, wait) => {
    sendSetupLink.mockResolvedValue({ sent: false, retryAfterSeconds: seconds })
    const { sheet, onLinkEmailed } = phone()
    await press(sendButton(sheet()))
    expect(fault(sheet())).toBe(`You asked for the link five times this hour. You can ask again in ${wait}.`)
    expect(within(sheet()).getByRole('alert').textContent).toBe(fault(sheet()))
    // In place of where the link goes, on the same sheet.
    expect(to(sheet())).toBeUndefined()
    expect(title(sheet()).textContent).toBe('Finish on your computer')
    expect(onLinkEmailed).not.toHaveBeenCalled()
    expect(sendButton(sheet()).disabled).toBe(false)
  })

  it('says any other failure under the button, counts nothing, and the button tries again', async () => {
    sendSetupLink.mockRejectedValueOnce(new Error('offline'))
    const { sheet, onLinkEmailed } = phone()
    await press(sendButton(sheet()))
    expect(fault(sheet())).toBe('Pulse could not send the link just now. Try again in a moment.')
    expect(to(sheet())).toBeUndefined()
    expect(onLinkEmailed).not.toHaveBeenCalled()
    sendSetupLink.mockResolvedValueOnce({ sent: true })
    await press(sendButton(sheet()))
    expect(sendSetupLink).toHaveBeenCalledTimes(2)
    expect(title(sheet()).textContent).toBe('Check your inbox')
    expect(fault(sheet())).toBeUndefined()
    expect(onLinkEmailed).toHaveBeenCalledTimes(1)
  })

  it('says a failed second send under "Send it again", which stays to be pressed', async () => {
    sendSetupLink.mockResolvedValueOnce({ sent: true })
    const { sheet, onLinkEmailed } = phone()
    await press(sendButton(sheet()))
    sendSetupLink.mockResolvedValueOnce({ sent: false, retryAfterSeconds: 600 })
    await press(againButton(sheet()))
    expect(fault(sheet())).toBe('You asked for the link five times this hour. You can ask again in 10 minutes.')
    expect(againButton(sheet()).textContent).toBe('Send it again')
    expect(againButton(sheet()).disabled).toBe(false)
    sendSetupLink.mockRejectedValueOnce(new Error('offline'))
    await press(againButton(sheet()))
    expect(fault(sheet())).toBe('Pulse could not send the link just now. Try again in a moment.')
    expect(onLinkEmailed).toHaveBeenCalledTimes(1)
  })

  it('"Go on here" brings the first sheet back, with the focus on its title', async () => {
    sendSetupLink.mockResolvedValue({ sent: true })
    const { sheet, flow } = phone()
    await press(sendButton(sheet()))
    await press(againButton(sheet()))
    await press(within(sheet()).getByRole('button', { name: 'Go on here' }))
    expect(sheet().getAttribute('data-question-phone')).toBe('ask')
    expect(title(sheet()).textContent).toBe('Finish on your computer')
    expect(document.activeElement).toBe(title(sheet()))
    expect(sendButton(sheet()).textContent).toBe('Email me the link')
    expect(to(sheet())).toBe('It goes to sam@example.com.')
    expect(sheet().querySelectorAll('[data-phone-choice]')).toHaveLength(3)
    expect(flow.setRoute).not.toHaveBeenCalled()
    // A send from it is a first send again, never a "Sent again".
    await press(sendButton(sheet()))
    expect(againButton(sheet()).textContent).toBe('Send it again')
  })

  it('names "the address you signed up with" once the vault is known to stay locked', async () => {
    auth = { user: { id: 'u1', email: '' }, vaultState: 'locked' }
    sendSetupLink.mockResolvedValue({ sent: true })
    const { sheet } = phone()
    expect(to(sheet())).toBe('It goes to the address you signed up with.')
    await press(sendButton(sheet()))
    expect(to(sheet())).toBe('The link is on its way to the address you signed up with. Open it on your computer and go on from there.')
  })

  it('names the address only from an open vault, even with one in hand', () => {
    auth = { user: { id: 'u1', email: 'sam@example.com' }, vaultState: 'locked' }
    const { sheet } = phone()
    expect(to(sheet())).toBe('It goes to the address you signed up with.')
    cleanup()
    auth = { user: { id: 'u1', email: 'sam@example.com' }, vaultState: 'unknown' }
    const next = phone()
    expect(to(next.sheet())).toBe(NBSP)
  })

  it('says nothing of where the link goes while the vault has not answered, holding the line\'s place, then names the address', () => {
    auth = { user: { id: 'u1', email: '' }, vaultState: 'unknown' }
    const { sheet, rerender } = phone()
    expect(to(sheet())).toBe(NBSP)
    expect(sheet().textContent).not.toContain('signed up with')
    auth = { user: { id: 'u1', email: 'sam@example.com' }, vaultState: 'open' }
    rerender()
    expect(to(sheet())).toBe('It goes to sam@example.com.')
  })

  it('says nothing either for an open vault with no address in hand, and after a send while the vault has not answered', async () => {
    auth = { user: { id: 'u1', email: '' }, vaultState: 'open' }
    const { sheet } = phone()
    expect(to(sheet())).toBe(NBSP)
    cleanup()
    auth = { user: { id: 'u1', email: '' }, vaultState: 'unknown' }
    sendSetupLink.mockResolvedValue({ sent: true })
    const next = phone()
    await press(sendButton(next.sheet()))
    expect(title(next.sheet()).textContent).toBe('Check your inbox')
    expect(to(next.sheet())).toBe(NBSP)
  })
})

describe('the setup screen (R41)', () => {
  it('says the steps are for the platform Pulse found, or the one picked, or any website', () => {
    expect(routeLine('self', SITE, flowOf())).toBe('example.com runs on Next.js, so these are the steps for Next.js.')
    expect(routeLine('self', SITE, flowOf({ platform: wordpress }))).toBe('These are the steps for WordPress.')
    expect(routeLine('self', SITE, flowOf({ platform: null, detected: null }))).toBe('These steps work on any website.')
    expect(routeLine('assistant', SITE, flowOf())).toContain('example.com')
    expect(routeLine('someone', SITE, flowOf())).toBe('You email the script to whoever looks after example.com.')
  })
  it('switches the route with the switcher, and shows the site key in the script of the steps', () => {
    const flow = flowOf()
    setup(flow)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Add Pulse to example.com')
    // Next.js gets the file that adds the script (step 8), which carries the key as the tag's data-site-key.
    expect(document.body.textContent).toContain(`script.dataset.siteKey = "${SITE.siteKey}"`)
    const group = screen.getByLabelText('Who adds the script')
    fireEvent.click(within(group).getByText('Someone else'))
    expect(flow.setRoute).toHaveBeenCalledWith('someone')
  })
  it('shows the site\'s picture on the device, or its name and icon until there is one', () => {
    setup(flowOf(), { preview: 'data:image/webp;base64,AAAA' })
    expect((screen.getByAltText('The home page of example.com') as HTMLImageElement).getAttribute('src')).toBe('data:image/webp;base64,AAAA')
    expect(document.querySelector('[data-device-site]')).toBeNull()
  })
  it('shows the site\'s name on a dark device when there is no picture', () => {
    setup(flowOf())
    const blank = document.querySelector('[data-device-site]') as HTMLElement
    expect(blank.textContent).toContain('Example')
    expect(blank.textContent).toContain('example.com')
  })
})

describe('the check panel', () => {
  it('counts down to the next look and looks now on request', () => {
    const flow = flowOf()
    setup(flow)
    expect(document.querySelector('[data-next-look]')?.textContent).toBe('Looks again in 42 s')
    fireEvent.click(screen.getByRole('button', { name: 'Look now' }))
    expect(flow.look).toHaveBeenCalledTimes(1)
  })
  it('says it is looking while a check runs, and does not offer a second', () => {
    setup(flowOf({ checking: true, nextLook: null, check: { status: 'running' } }))
    expect(document.querySelector('[data-next-look]')?.textContent).toBe('Looking now')
    expect((screen.getByRole('button', { name: 'Look now' }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('offers no countdown and no button to a person who may not start a check', () => {
    setup(flowOf({ nextLook: null }), { canEdit: false })
    expect(screen.queryByRole('button', { name: 'Look now' })).toBeNull()
    expect(document.querySelector('[data-watch]')?.textContent).toContain('Pulse shows the first visit here as soon as it arrives.')
  })
  it('says so when the latest look could not start', () => {
    setup(flowOf(), { lookFailed: true })
    expect(document.querySelector('[data-watch]')?.textContent).toContain("The last look couldn't start. Look now to try again.")
  })
  it('reads a missing script as a step still open after a look by itself, and in the app\'s own words after "Look now"', () => {
    const done: InstallCheckState = {
      status: 'done',
      finished_at: new Date().toISOString(),
      passed: false,
      steps: [
        { key: 'page', state: 'pass', status: 200, ms: 300 },
        { key: 'tag', state: 'fail', cause: 'missing' },
        { key: 'script', state: 'skipped' },
        { key: 'visit', state: 'skipped' },
      ],
    }
    const calm = 'The script is not on the page yet. Pulse looks again by itself.'
    setup(flowOf({ check: done, asked: false }))
    expect(document.querySelector('[data-watch]')?.textContent).toContain(calm)
  })
  it('gives a look the person asked for the app\'s own sentence', () => {
    const done: InstallCheckState = {
      status: 'done',
      finished_at: new Date().toISOString(),
      passed: false,
      steps: [
        { key: 'page', state: 'pass', status: 200, ms: 300 },
        { key: 'tag', state: 'fail', cause: 'missing' },
        { key: 'script', state: 'skipped' },
        { key: 'visit', state: 'skipped' },
      ],
    }
    setup(flowOf({ check: done, asked: true }))
    const panel = document.querySelector('[data-watch]')?.textContent ?? ''
    expect(panel).toContain('Pulse found no script on your homepage.')
    expect(panel).not.toContain('Pulse looks again by itself.')
  })
})

describe('the first visit', () => {
  it('says the first visit is in, takes the check panel away, and opens the dashboard', () => {
    const props = setup(flowOf({ live: true, nextLook: null }))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Pulse is on example.com')
    expect(document.querySelector('[data-watch]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open the dashboard' }))
    expect(props.leave).toHaveBeenCalledTimes(1)
  })
  it('names the checkout on the button for a person who came for one', () => {
    setup(flowOf({ live: true }), { openLabel: 'Continue to checkout' })
    expect(screen.getByRole('button', { name: 'Continue to checkout' })).toBeTruthy()
  })
  it('the button raises the dashboard when it is given the rise (R55), and leaves without it', () => {
    const open = vi.fn()
    const props = setup(flowOf({ live: true, nextLook: null }), { open })
    fireEvent.click(screen.getByRole('button', { name: 'Open the dashboard' }))
    expect(open).toHaveBeenCalledTimes(1)
    expect(props.leave).not.toHaveBeenCalled()
  })
  it('the empty dashboard waits under the window until the first visit, then stands at the foot (R55)', () => {
    const peekRef = { current: null as HTMLDivElement | null }
    setup(flowOf({ live: false }), { peekRef })
    const waiting = document.querySelector('[data-peek]')
    expect(waiting?.getAttribute('data-peek')).toBe('down')
    // A picture, never a control: the sheet's button is the one way on.
    expect(waiting?.getAttribute('aria-hidden')).toBe('true')
    expect(waiting?.querySelector('button, a, [tabindex]')).toBeNull()
    expect(waiting?.querySelector('img')?.getAttribute('src')).toMatch(/\/overhaul\/setup-flow-v1\/dashboard-skeleton\.webp$/)
    cleanup()
    setup(flowOf({ live: true, nextLook: null }), { peekRef })
    expect(document.querySelector('[data-peek]')?.getAttribute('data-peek')).toBe('up')
    // The rise starts from this frame.
    expect(peekRef.current).toBe(document.querySelector('.ob-peek-frame'))
  })
})

describe('visits from another address', () => {
  const other = (over: Partial<SetupFlow> = {}) => flowOf({ seen: { local: false, other: 'www.other.example' }, ...over })

  it('offers to use the other address, without www., and changes it', async () => {
    changeSiteAddress.mockResolvedValue({ change: 'ok', host: 'other.example' })
    const props = setup(other())
    fireEvent.click(screen.getByRole('button', { name: 'Use other.example' }))
    await act(async () => {})
    expect(changeSiteAddress).toHaveBeenCalledWith(SITE.id, 'other.example')
    expect(props.onAddressChanged).toHaveBeenCalledWith('other.example')
    expect(toastSuccess).toHaveBeenCalledWith("The site's address is other.example now.")
  })
  it('says why a change was refused, in one line', async () => {
    changeSiteAddress.mockResolvedValue({ change: 'taken', host: 'other.example' })
    const props = setup(other())
    fireEvent.click(screen.getByRole('button', { name: 'Use other.example' }))
    await act(async () => {})
    expect(document.querySelector('[data-seen-refused]')?.textContent).toBe('other.example is already on Pulse in another team.')
    expect(props.onAddressChanged).not.toHaveBeenCalled()
  })
  it('says a change that could not be asked did not happen', async () => {
    changeSiteAddress.mockRejectedValue(new Error('network'))
    const props = setup(other())
    fireEvent.click(screen.getByRole('button', { name: 'Use other.example' }))
    await act(async () => {})
    expect(toastError).toHaveBeenCalledWith("Couldn't change the address. Try again.")
    expect(props.onAddressChanged).not.toHaveBeenCalled()
  })
  it('says the change is made when only reading the site again failed', async () => {
    changeSiteAddress.mockResolvedValue({ change: 'ok', host: 'other.example' })
    setup(other(), { onAddressChanged: vi.fn().mockRejectedValue(new Error('read')) })
    fireEvent.click(screen.getByRole('button', { name: 'Use other.example' }))
    await act(async () => {})
    expect(toastSuccess).toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledWith('The address is changed. Reload the page to see it everywhere.')
  })
  it('keeps the site\'s address on request, and remembers it for that address', () => {
    setup(other())
    fireEvent.click(screen.getByRole('button', { name: 'Keep example.com' }))
    expect(document.querySelector('[data-seen="other"]')).toBeNull()
    expect(localStorage.getItem(`pulse_setup_keep_address_${SITE.id}`)).toBe('www.other.example')
  })
  it('gives a person who may not edit the site no buttons', () => {
    setup(other(), { canEdit: false })
    expect(screen.queryByRole('button', { name: 'Use other.example' })).toBeNull()
    expect(document.querySelector('[data-seen="other"]')?.textContent).toContain('Someone who can edit the site can change its address in Settings.')
  })
  it('shows nothing about it once the first visit is in', () => {
    setup(other({ live: true }))
    expect(document.querySelector('[data-seen]')).toBeNull()
  })
  it('the panel itself draws nothing once the first visit is in, wherever it stands', () => {
    const { container } = render(<Seen site={SITE} flow={other({ live: true })} canEdit onAddressChanged={vi.fn()} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('refusalLine', () => {
  it('has one sentence for every refusal', () => {
    const cases: [Parameters<typeof refusalLine>[0], string][] = [
      [{ change: 'yours', host: 'a.example', site_id: 'x' }, 'a.example is already one of your sites.'],
      [{ change: 'taken', host: 'a.example' }, 'a.example is already on Pulse in another team.'],
      [{ change: 'limited' }, "This site's address was changed 10 times today. You can change it again tomorrow."],
      [{ change: 'attached', host: 'a.example', attached: ['search_console'] }, 'Search Console is connected to example.com. Disconnect it in Integrations, then change the address.'],
      [
        { change: 'attached', host: 'a.example', attached: ['search_console', 'bing', 'import'] },
        'Search Console, Bing Webmaster Tools and A data import are connected to example.com. Disconnect them in Integrations, then change the address.',
      ],
      [{ change: 'locked', host: 'a.example' }, 'The first visit is in, so the address is locked now.'],
      [{ change: 'same', host: 'a.example' }, "a.example is already this site's address."],
      [{ change: 'pending_deletion', host: 'a.example' }, 'a.example belongs to a deleted site that is still in the bin.'],
      [{ change: 'invalid' }, "typed.example can't be a site's address."],
    ]
    for (const [answer, line] of cases) expect(refusalLine(answer, 'example.com', 'typed.example')).toBe(line)
  })
})

describe('the routes on the setup screen', () => {
  const at = (route: Route) => flowOf({ route })
  it('opens each assistant with the whole prompt in its link', () => {
    setup(at('assistant'))
    const links = document.querySelectorAll('[data-assistant]')
    expect([...links].map((l) => new URL((l as HTMLAnchorElement).href).hostname)).toEqual(['claude.ai', 'chatgpt.com', 'cursor.com'])
    for (const l of links) expect(decodeURIComponent((l as HTMLAnchorElement).href)).toContain('Site: example.com')
  })
  it.each([true, false])('hands "someone else" off by email only, whether the person can edit the site (%s) or not', (canEdit) => {
    setup(at('someone'), { canEdit })
    const text = document.body.textContent ?? ''
    expect(text).toContain(
      "The email holds the script for example.com, where it goes and a link to every platform's guide. Once it's on the site, the first visit shows here.",
    )
    expect(text).toContain('"Email it" opens your own mail app with the message written. Pulse sends nothing and never sees the address.')
    const mail = screen.getByRole('link', { name: 'Email it' }) as HTMLAnchorElement
    expect(mail.getAttribute('href')).toBe(developerEmailHref(SITE.domain, SITE.siteKey))
    expect(mail.getAttribute('href')).toMatch(/^mailto:/)
    expect(document.querySelector('[data-install-link]')).toBeNull()
    expect(screen.queryByText('Copy the link')).toBeNull()
    expect(screen.queryByText('Try again')).toBeNull()
  })
})
