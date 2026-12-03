import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import Select, { type SelectOption } from '@/components/ui/select'

// ---------------------------------------------------------------------------
// 03-12-2026: an option may carry an icon (the funnel editor's lists: a page, an event, an operator, a field). It is
// drawn before the label in the list and on the closed field when that option is picked, hidden from assistive
// technology (the label names the option), and a list whose options carry none draws exactly as before.
// ---------------------------------------------------------------------------

// jsdom has no scrollIntoView; the Select keeps its highlighted option in view with it.
Element.prototype.scrollIntoView = vi.fn()

const mark = (name: string) => <svg data-mark={name} />

function Picker({ options }: { options: SelectOption[] }) {
  const [value, setValue] = useState(options[0].value)
  return <Select variant="input" fullWidth value={value} onChange={setValue} options={options} />
}

const WITH_ICONS: SelectOption[] = [
  { value: 'page', label: 'Page', icon: mark('page') },
  { value: 'event', label: 'Event', icon: mark('event') },
]
const PLAIN: SelectOption[] = [
  { value: 'page', label: 'Page' },
  { value: 'event', label: 'Event' },
]

describe('Select: an option with an icon', () => {
  it('draws the picked option icon on the closed field, hidden from assistive technology, and keeps the name', () => {
    render(<Picker options={WITH_ICONS} />)
    const trigger = screen.getByRole('button', { name: 'Page' })
    const icon = trigger.querySelector('[data-mark="page"]')
    expect(icon).not.toBeNull()
    expect(icon!.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('draws every option with its own icon in the list, and the field follows the pick', () => {
    render(<Picker options={WITH_ICONS} />)
    fireEvent.click(screen.getByRole('button', { name: 'Page' }))
    const options = screen.getAllByRole('option')
    expect(options.map((o) => o.querySelector('[data-mark]')?.getAttribute('data-mark'))).toEqual(['page', 'event'])
    expect(screen.getByRole('option', { name: 'Event' })).toBeTruthy()
    fireEvent.click(screen.getByRole('option', { name: 'Event' }))
    expect(screen.getByRole('button', { name: 'Event' }).querySelector('[data-mark="event"]')).not.toBeNull()
  })

  it('a list without icons draws no icon slot, on the field or in the list', () => {
    const { container } = render(<Picker options={PLAIN} />)
    expect(container.querySelector('[aria-hidden="true"] svg, [data-mark]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Page' }))
    for (const o of screen.getAllByRole('option')) expect(o.querySelector('[aria-hidden="true"]')).toBeNull()
  })
})
