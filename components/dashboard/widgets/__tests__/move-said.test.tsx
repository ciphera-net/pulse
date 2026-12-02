import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, renderHook, screen } from '@testing-library/react'
import { toast } from '@ciphera-net/facet'
import { useWidgetsState, widgets, type Placed } from '../store'
import { MOVE_TOAST_ID, editChrome, movedTo } from '../chrome'
import type { FrameCtx } from '../registry'
import type { Handle } from '../WidgetGrid'

// Customize's arrow buttons say where a widget went (W24, W26; 02-12-2026): Pulse's toast says "Chart moved to place 2
// of 11", the words keyboard dragging speaks, one toast at a time. An arrow at the first or last place stays focusable
// and does nothing (W25): a disabled button lets go of focus, and the keyboard lands at the top of the page.
const site = 'c0a80121-7ac0-4e1c-9f1e-1a2b3c4d5e6f'
const three: Placed[] = [{ id: 'chart', size: 'xl' }, { id: 'sources', size: 'l' }, { id: 'pages', size: 'l' }]
const order = () => (renderHook(() => useWidgetsState()).result.current.draft ?? []).map((p) => p.id)
const handle: Handle = { ref: () => {}, props: {} }
const ctx = { siteId: site } as unknown as FrameCtx
const chromeFor = (placed: Placed, index: number) =>
  render(<>{editChrome({ placed, index, count: three.length, handle, dragging: false, siteId: site, ctx })}</>)

beforeEach(() => { vi.spyOn(toast, 'success').mockReturnValue(MOVE_TOAST_ID) })
afterEach(() => { vi.restoreAllMocks(); widgets.cancelEdit() })

describe('the arrow buttons say where a widget went', () => {
  it('words it as keyboard dragging does, with the total', () => {
    expect(movedTo('Chart', 2, 11)).toBe('Chart moved to place 2 of 11')
  })

  it('Move later moves the widget and says its new place, in the one move toast', () => {
    widgets.startEdit(site, three, 'r1')
    chromeFor(three[0], 0)
    fireEvent.click(screen.getByRole('button', { name: 'Move Chart later' }))
    expect(order()).toEqual(['sources', 'chart', 'pages'])
    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(toast.success).toHaveBeenCalledWith('Chart moved to place 2 of 3', { id: MOVE_TOAST_ID })
  })

  it('Move earlier says the place above', () => {
    widgets.startEdit(site, three, 'r1')
    chromeFor(three[2], 2)
    fireEvent.click(screen.getByRole('button', { name: 'Move Pages earlier' }))
    expect(order()).toEqual(['chart', 'pages', 'sources'])
    expect(toast.success).toHaveBeenCalledWith('Pages moved to place 2 of 3', { id: MOVE_TOAST_ID })
  })

  it('at the first place the earlier arrow keeps focus, moves nothing and says nothing (W25)', () => {
    widgets.startEdit(site, three, 'r1')
    chromeFor(three[0], 0)
    const end = screen.getByRole('button', { name: 'Move Chart earlier' })
    // aria-disabled, never disabled: a disabled button lets go of focus.
    expect(end.getAttribute('aria-disabled')).toBe('true')
    expect(end).toHaveProperty('disabled', false)
    end.focus()
    expect(document.activeElement).toBe(end)
    fireEvent.click(end)
    expect(order()).toEqual(['chart', 'sources', 'pages'])
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('at the last place the later arrow keeps focus, moves nothing and says nothing', () => {
    widgets.startEdit(site, three, 'r1')
    chromeFor(three[2], 2)
    const end = screen.getByRole('button', { name: 'Move Pages later' })
    expect(end.getAttribute('aria-disabled')).toBe('true')
    expect(end).toHaveProperty('disabled', false)
    fireEvent.click(end)
    expect(order()).toEqual(['chart', 'sources', 'pages'])
    expect(toast.success).not.toHaveBeenCalled()
  })
})
