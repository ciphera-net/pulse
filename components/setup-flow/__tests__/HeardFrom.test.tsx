import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'

// "How did you hear about Pulse?" as drawn (R172 to R176): the words, the icons, what one click does, the box under
// Other, "Skip", and the thanks before the setup goes on. The setup's own handling (the write, the counts, what comes
// next) is SetupFlowPage's test.
vi.mock('@/components/sites/SiteFavicon', () => ({ SiteFavicon: () => <span data-testid="favicon" /> }))

import { HEARD_FROM_ANSWERS, HEARD_FROM_WORDS, HeardFromScreen, THANKS_MS } from '../HeardFrom'
import { PHONE_CHOICE, TILE } from '../screens'
import type { FlowSite } from '../data'

const SITE: FlowSite = { id: 's1', domain: 'status.example.com', name: 'Status', siteKey: null }
const LABELS = ['Google search', 'Google ad', 'X', 'LinkedIn', 'Friend or colleague', 'A directory', 'An AI assistant', 'Other']
const VALUES = ['google_search', 'google_ad', 'x', 'linkedin', 'friend', 'directory', 'ai_assistant', 'other']

let onAnswer = vi.fn()
let onSkip = vi.fn()
let onDone = vi.fn()
const draw = () => render(<HeardFromScreen site={SITE} onAnswer={onAnswer} onSkip={onSkip} onDone={onDone} />)
const answerButton = (value: string) => document.querySelector<HTMLButtonElement>(`[data-heard-answer="${value}"]`)!
const line = () => document.querySelector('[data-heard-line]')!.textContent

beforeEach(() => {
  vi.useFakeTimers()
  onAnswer = vi.fn()
  onSkip = vi.fn()
  onDone = vi.fn()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('HeardFromScreen', () => {
  it('asks the question in the ruled words, with the eight answers in order and Skip', () => {
    draw()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('How did you hear about Pulse?')
    expect(line()).toBe('It helps us see what brings people to Pulse.')
    const group = screen.getByRole('group', { name: 'How did you hear about Pulse?' })
    const rows = within(group).getAllByRole('button')
    expect(rows.map((b) => b.textContent)).toEqual(LABELS)
    expect(rows.map((b) => b.getAttribute('data-heard-answer'))).toEqual(VALUES)
    expect(screen.getByRole('button', { name: 'Skip' })).toBeTruthy()
    // The way past is Skip alone: the header carries the brand and no way to the dashboard.
    expect(screen.queryByText('Go to the dashboard')).toBeNull()
    expect(document.querySelector('[data-leave]')).toBeNull()
    // The box is not there until Other is pressed.
    expect(screen.queryByPlaceholderText('Where was it? (optional)')).toBeNull()
    expect(screen.queryByText('Done')).toBeNull()
    // The setup's own page: the person's site at the foot.
    expect(document.querySelector('[data-foot]')).toBeTruthy()
    expect(screen.getByText('Status')).toBeTruthy()
  })

  it('gives each answer its icon in the route card tile: the brand marks, a megaphone for the ad, the app icons', () => {
    draw()
    for (const value of VALUES) {
      const tile = answerButton(value).firstElementChild!
      expect(tile.className).toBe(TILE)
    }
    const brand = (value: string) => answerButton(value).querySelector('img')
    expect(brand('google_search')!.getAttribute('src')).toMatch(/\/icons\/brands\/google\.svg$/)
    expect(brand('x')!.getAttribute('src')).toMatch(/\/icons\/brands\/x\.svg$/)
    expect(brand('linkedin')!.getAttribute('src')).toMatch(/\/icons\/brands\/linkedin\.svg$/)
    for (const value of ['google_search', 'x', 'linkedin']) {
      expect(brand(value)!.getAttribute('alt')).toBe('')
      expect(brand(value)!.getAttribute('width')).toBe('20')
    }
    // "Google ad" has its own icon, never Google's mark (R175).
    for (const value of ['google_ad', 'friend', 'directory', 'ai_assistant', 'other']) {
      expect(brand(value)).toBeNull()
      const svg = answerButton(value).querySelector('svg')
      expect(svg).toBeTruthy()
      // Each stands in the route cards' ink, as RouteIcon stands its own.
      expect(svg!.parentElement!.className).toContain('[&_svg]:!fill-current')
      expect(svg!.querySelector('path')?.getAttribute('d')).toBeTruthy()
    }
    // The four app icons differ from one another.
    const drawn = ['google_ad', 'friend', 'directory', 'ai_assistant', 'other'].map((v) => answerButton(v).querySelector('svg')!.innerHTML)
    expect(new Set(drawn).size).toBe(drawn.length)
  })

  it('draws every answer as the phone question row, a step lower on a phone, in one column there and two from sm', () => {
    draw()
    for (const value of VALUES) {
      const cls = answerButton(value).className
      expect(cls.startsWith(PHONE_CHOICE)).toBe(true)
      // R176: the wide rows are py-3 (66 px with the 40 px tile), the phone rows py-2 (58 px), which is what fits a
      // 390 by 844 window (measured: Pulse/docs/data/08-12-2026-how-did-you-hear-build/).
      expect(cls).toContain(' py-3 ')
      expect(cls).toContain('max-sm:py-2')
    }
    const group = document.querySelector('[data-heard-answers]')!
    expect(group.className).toBe('grid gap-2.5 sm:grid-cols-2')
  })

  it('takes one click as the answer, says thanks, and goes on once the thanks has stood', () => {
    draw()
    fireEvent.click(answerButton('linkedin'))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith('linkedin', undefined)
    expect(line()).toBe('Thanks for telling us.')
    // The chosen answer carries the picked hairline; nothing else can be pressed now.
    expect(answerButton('linkedin').className).toContain('!border-white/[0.28]')
    for (const value of VALUES) expect(answerButton(value).disabled).toBe(true)
    expect(document.querySelector('[data-heard-skip]')!.className).toContain('invisible')
    fireEvent.click(answerButton('x'))
    fireEvent.click(document.querySelector('[data-heard-skip]')!)
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onSkip).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(THANKS_MS - 1))
    expect(onDone).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('answers each of the seven one-click answers with its own value', () => {
    for (const value of VALUES.filter((v) => v !== 'other')) {
      onAnswer = vi.fn()
      const { unmount } = draw()
      fireEvent.click(answerButton(value))
      expect(onAnswer).toHaveBeenCalledWith(value, undefined)
      unmount()
    }
  })

  it('opens a box under Other, and Done sends its words', () => {
    draw()
    fireEvent.click(answerButton('other'))
    expect(onAnswer).not.toHaveBeenCalled()
    expect(answerButton('other').getAttribute('aria-expanded')).toBe('true')
    expect(answerButton('other').className).toContain('!border-white/[0.28]')
    const box = screen.getByPlaceholderText('Where was it? (optional)') as HTMLInputElement
    expect(box.maxLength).toBe(200)
    expect(box.value).toBe('')
    expect(document.activeElement).toBe(box)
    expect(answerButton('other').getAttribute('aria-controls')).toBe(document.querySelector('[data-heard-other]')!.id)
    fireEvent.change(box, { target: { value: '  a podcast  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    expect(onAnswer).toHaveBeenCalledWith('other', 'a podcast')
    expect(line()).toBe('Thanks for telling us.')
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(onAnswer).toHaveBeenCalledTimes(1)
    act(() => vi.advanceTimersByTime(THANKS_MS))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('sends Other with no words when the box is left empty, and Enter is Done', () => {
    draw()
    fireEvent.click(answerButton('other'))
    fireEvent.submit(document.querySelector('[data-heard-other]')!)
    expect(onAnswer).toHaveBeenCalledWith('other', undefined)
  })

  it('closes the box when Other is pressed again, and keeps what was typed', () => {
    draw()
    fireEvent.click(answerButton('other'))
    fireEvent.change(screen.getByPlaceholderText('Where was it? (optional)'), { target: { value: 'a meetup' } })
    fireEvent.click(answerButton('other'))
    expect(screen.queryByPlaceholderText('Where was it? (optional)')).toBeNull()
    expect(answerButton('other').getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(answerButton('other'))
    expect((screen.getByPlaceholderText('Where was it? (optional)') as HTMLInputElement).value).toBe('a meetup')
  })

  it('skips at once: no answer, no thanks, and the setup goes on through Skip alone', () => {
    draw()
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(onSkip).toHaveBeenCalledTimes(1)
    expect(onAnswer).not.toHaveBeenCalled()
    expect(line()).toBe('It helps us see what brings people to Pulse.')
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(onSkip).toHaveBeenCalledTimes(1)
    act(() => vi.advanceTimersByTime(THANKS_MS * 2))
    expect(onDone).not.toHaveBeenCalled()
  })

  it('writes no dash, no curly quote and no mono type anywhere on the screen', () => {
    draw()
    fireEvent.click(answerButton('other'))
    const words = [
      ...Object.values(HEARD_FROM_WORDS),
      ...HEARD_FROM_ANSWERS.map((a) => a.label),
      document.body.textContent ?? '',
      screen.getByPlaceholderText('Where was it? (optional)').getAttribute('placeholder') ?? '',
    ]
    for (const w of words) expect(w).not.toMatch(/[–—‘’“”]/)
    expect(document.body.innerHTML).not.toContain('font-mono')
  })
})
