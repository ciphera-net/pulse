import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import Select from '@/components/ui/select'

// ---------------------------------------------------------------------------
// 03-12-2026: in the funnel editor (a modal dialog) the step's Type list opened and took no press. A modal dialog
// switches pointer events off on the body, and a Select draws its list on the body (outside the dialog's box, so the
// dialog's scroll never clips it). jsdom does no hit testing, so the test asks what a browser asks: the pointer-events
// value an option inherits, from itself up through the body.
// ---------------------------------------------------------------------------

vi.mock('framer-motion', () => import('@/components/settings/__tests__/framer-mock'))
// jsdom has no scrollIntoView; the Select keeps its highlighted option in view with it.
Element.prototype.scrollIntoView = vi.fn()

/** The pointer-events value a browser uses for an element: its own, or the nearest ancestor's (it is inherited). */
function pointerEventsOf(el: Element | null): string {
  for (let node = el; node; node = node.parentElement) {
    const value = (node as HTMLElement).style?.pointerEvents
    if (value) return value
  }
  return 'auto'
}

const KINDS = [
  { value: 'page', label: 'Page' },
  { value: 'event', label: 'Event' },
  { value: 'outbound', label: 'Outbound link' },
]

function Editor({ onOpenChange }: { onOpenChange: (open: boolean) => void }) {
  const [kind, setKind] = useState('page')
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Create funnel</DialogTitle>
        <DialogDescription>Steps</DialogDescription>
        <Select variant="input" fullWidth value={kind} onChange={setKind} options={KINDS} />
        <span data-kind={kind} />
      </DialogContent>
    </Dialog>
  )
}

describe('a Select inside a modal dialog', () => {
  it('its list takes presses, and a pick changes the value without closing the dialog', () => {
    const onOpenChange = vi.fn()
    render(<Editor onOpenChange={onOpenChange} />)
    // The modal dialog has switched pointer events off for everything outside its box.
    expect(document.body.style.pointerEvents).toBe('none')
    fireEvent.click(screen.getByRole('button', { name: 'Page' }))
    const option = screen.getByRole('option', { name: 'Event' })
    expect(option.closest('[role="dialog"]')).toBeNull()
    expect(pointerEventsOf(option)).toBe('auto')
    fireEvent.pointerDown(option)
    fireEvent.mouseDown(option)
    fireEvent.click(option)
    expect(document.querySelector('[data-kind]')?.getAttribute('data-kind')).toBe('event')
    expect(screen.queryByRole('option')).toBeNull()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
})
