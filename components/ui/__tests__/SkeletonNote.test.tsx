import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Funnel } from '@phosphor-icons/react'
import { SkeletonNote, NOTE_CARD } from '../SkeletonNote'
import { GhostBar, GhostRows, GhostStrip } from '../ghost'

// ---------------------------------------------------------------------------
// The empty page's one note over its skeleton (look E1): every view draws it through this component. The skeleton is
// seen and never read out or reached; the note is the app's confirm-dialog glass at the toast's width, holding Pulse's
// one empty state (an icon, a title, one line, at most one bordered button).
// ---------------------------------------------------------------------------

const NOTE = { icon: <Funnel />, title: 'No funnels yet', description: 'Create a funnel to see how visitors move through your site and where they leave.' }

describe('SkeletonNote', () => {
  it('draws the skeleton inside one ghost: hidden from a screen reader and out of reach', () => {
    render(<SkeletonNote note={NOTE}><GhostBar className="h-2 w-10" /><button type="button">Inside</button></SkeletonNote>)
    const ghost = document.querySelector('[data-skeleton-note] > [data-ghost]') as HTMLElement
    expect(ghost.getAttribute('aria-hidden')).toBe('true')
    expect(ghost.hasAttribute('inert')).toBe(true)
    expect(ghost.className).toContain('pointer-events-none')
    expect(ghost.querySelector('[data-ghost-bar]')).not.toBeNull()
    // A control left inside the skeleton is not one a reader can find.
    expect(screen.queryByRole('button', { name: 'Inside' })).toBeNull()
  })

  it('stands the note on the confirm dialog glass at the toast width, with nothing beside the recipe', () => {
    render(<SkeletonNote note={NOTE}><div /></SkeletonNote>)
    const card = document.querySelector('[data-skeleton-note-card]') as HTMLElement
    expect(card.className).toBe(NOTE_CARD)
    expect(NOTE_CARD.split(' ').sort()).toEqual(['border', 'facet-glass', 'max-w-md', 'p-6', 'pointer-events-auto', 'rounded-none', 'w-full'])
    // The card is outside the ghost: it is the one thing on the page a reader hears.
    expect(card.closest('[data-ghost]')).toBeNull()
    expect(screen.getByRole('heading', { name: 'No funnels yet' })).toBeInTheDocument()
    expect(card.querySelector('p')?.textContent).toBe(NOTE.description)
  })

  it('holds Pulse\'s one empty state without its own padding, and at most its one bordered action', () => {
    const onClick = vi.fn()
    render(<SkeletonNote note={{ ...NOTE, action: { label: 'Create funnel', onClick } }}><div /></SkeletonNote>)
    const state = document.querySelector('[data-skeleton-note-card] [data-empty-state]') as HTMLElement
    expect(state.className).toContain('p-0')
    expect(state.className).not.toMatch(/\bpy-12\b|\bpx-6\b/)
    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(1)
    fireEvent.click(buttons[0])
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('with no action draws the title and the line alone', () => {
    render(<SkeletonNote note={NOTE}><div /></SkeletonNote>)
    expect(document.querySelectorAll('[data-skeleton-note-card] a, [data-skeleton-note-card] button')).toHaveLength(0)
  })

  it('outside the shell (nothing to measure) gives the note the whole block, its room growing to hold it', () => {
    render(<SkeletonNote note={NOTE}><div /></SkeletonNote>)
    const room = document.querySelector('[data-skeleton-note-room]') as HTMLElement
    expect(room.style.top).toBe('0px')
    expect(room.style.height).toBe('100%')
    expect(room.style.bottom).toBe('')
    expect(room.className).toContain('min-h-fit')
    expect(room.className).toContain('pointer-events-none')
  })
})

describe('the ghost pieces', () => {
  it('draws a list\'s rows with a bar under each column, in the column\'s own classes', () => {
    render(<GhostRows rows={3} cells={['w-14 inline-flex', 'w-12 hidden cq-[380px]:inline-flex']} middle="ml-4 w-[168px]" />)
    const rows = document.querySelectorAll('[data-ghost-row]')
    expect(rows).toHaveLength(3)
    const cells = rows[0].querySelectorAll('[data-ghost-cell]')
    expect(cells).toHaveLength(3)
    expect(cells[0].className).toBe('ml-4 w-[168px]')
    expect(cells[1].className).toContain('w-14 inline-flex')
    expect(cells[2].className).toContain('hidden cq-[380px]:inline-flex')
  })

  it('draws a strip with each figure\'s name over a bar, and no figure, change or line of its own', () => {
    render(<GhostStrip figures={[{ icon: <Funnel />, label: 'Entered' }, { icon: <Funnel />, label: 'Completed' }]} />)
    const names = [...document.querySelectorAll('[data-figure-name]')].map((n) => n.textContent)
    expect(names).toEqual(['Entered', 'Completed'])
    expect(document.querySelectorAll('[data-ghost-strip] [data-ghost-bar]')).toHaveLength(2)
    expect(document.querySelector('[data-ghost-strip]')?.textContent).toBe('EnteredCompleted')
  })

  it('every bar is the one neutral fill, never the loading pieces\' band', () => {
    render(<GhostRows rows={2} cells={['w-10 inline-flex']} />)
    for (const bar of document.querySelectorAll('[data-ghost-bar]')) {
      expect(bar.className).toContain('bg-neutral-800')
      expect(bar.className).not.toMatch(/\bskeleton\b|orange|animate-/)
    }
  })
})
