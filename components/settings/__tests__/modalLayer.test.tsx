import { describe, it, expect, afterEach } from 'vitest'
import { render, cleanup, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { ModalLayer, MODAL_SCROLL_CLASS } from '../modalChrome'

/**
 * A settings dialog's overlay is drawn under <body>, whatever page renders it.
 *
 * AccountPage renders its dialogs as the last children of KitPage, a `space-y-12` stack. Drawn there, the overlay took
 * the stack's `margin-top: 48px`, and a top margin on a `fixed inset-0` box moves its top edge: the backdrop started
 * 48 px down and the top bar stayed bright while the recovery phrase was shown. jsdom has no layout, so this checks the
 * structure that prevents it; the geometry was measured in Chrome (overlay top 48 before, 0 after).
 */
describe('ModalLayer', () => {
  afterEach(cleanup)

  it('draws the overlay as a child of <body>, outside the spaced stack that renders it', () => {
    render(
      <div data-kit="" className="space-y-12">
        <section>Profile</section>
        <ModalLayer>
          <div className={MODAL_SCROLL_CLASS} role="dialog" aria-label="Set up a recovery phrase" />
        </ModalLayer>
      </div>,
    )
    const dialog = screen.getByRole('dialog', { name: 'Set up a recovery phrase' })
    expect(dialog.parentElement).toBe(document.body)
    expect(dialog.closest('[data-kit]')).toBeNull()
  })

  it('draws nothing on the server, so a layer rendered while the page hydrates matches what the server sent', () => {
    expect(renderToString(<ModalLayer><div role="dialog" aria-label="A dialog" /></ModalLayer>)).toBe('')
  })

  it('takes nothing from the stack: the page keeps only its own children', () => {
    const { container } = render(
      <div data-kit="" className="space-y-12">
        <section>Profile</section>
        <ModalLayer>
          <div role="dialog" aria-label="A dialog" />
        </ModalLayer>
      </div>,
    )
    expect(container.querySelector('[data-kit]')!.children).toHaveLength(1)
  })
})
