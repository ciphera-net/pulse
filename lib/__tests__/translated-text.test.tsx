import { act } from 'react'
import { beforeAll, describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { watchTranslations } from '../translated-text'

// A page the browser has translated (lib/translated-text). The translator of these tests does what Chrome's does: it
// takes a text out and puts <font><font>…</font></font> where it stood, in one step or in two, and translates again
// what is new on the page.

const seen = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

function translate(root: Node, inTwoSteps = false) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const texts: Text[] = []
  while (walk.nextNode()) {
    const text = walk.currentNode as Text
    if (text.data.trim() && !text.parentElement?.closest('font, [translate="no"]')) texts.push(text)
  }
  for (const text of texts) {
    const font = document.createElement('font')
    font.appendChild(document.createElement('font')).textContent = `«${text.data}»`
    if (inTwoSteps) {
      text.parentNode?.insertBefore(font, text)
      text.parentNode?.removeChild(text)
    } else {
      text.parentNode?.replaceChild(font, text)
    }
  }
}

/** A live count, words that come and go, and letters that change places. */
function Live({ n, keyed = false }: { n: number; keyed?: boolean }) {
  return (
    <p>
      {n} visitors{n > 2 && ' and more'}
      {keyed && (n % 2 ? ['a', 'b'] : ['b', 'a']).map((k) => <b key={k}>{k}</b>)}
      {n < 4 ? 'now' : null}
    </p>
  )
}

beforeAll(() => { watchTranslations() })

describe('a translated page', () => {
  for (const inTwoSteps of [false, true]) {
    it(`shows a new value where the translator had replaced the old one (${inTwoSteps ? 'in two steps' : 'in one'})`, async () => {
      const { container, rerender } = render(<Live n={1} />)
      translate(container, inTwoSteps)
      await seen()
      expect(container.textContent).toBe('«1»« visitors»«now»')

      rerender(<Live n={2} />)
      // The new number is on the page, and only once; what did not change keeps its translation.
      expect(container.textContent).toBe('2« visitors»«now»')

      // What is new is translated in its turn, and the next value replaces that.
      translate(container, inTwoSteps)
      await seen()
      expect(container.textContent).toBe('«2»« visitors»«now»')
      rerender(<Live n={3} />)
      // "now" is where React puts the new words in front of, so it is back too, to be translated again.
      expect(container.textContent).toBe('3« visitors» and morenow')
    })

    it(`takes a translated text away without breaking the page (${inTwoSteps ? 'in two steps' : 'in one'})`, async () => {
      const { container, rerender, unmount } = render(<Live n={1} keyed />)
      translate(container, inTwoSteps)
      await seen()
      rerender(<Live n={4} keyed />)
      expect(container.textContent).toBe('4« visitors» and more«b»«a»')
      unmount()
      expect(container.textContent).toBe('')
    })
  }

  it('leaves a page nobody translates alone', async () => {
    const { container, rerender } = render(<Live n={1} />)
    rerender(<Live n={3} />)
    expect(container.textContent).toBe('3 visitors and morenow')
    // A <font> of somebody else is no translation: its text is not brought back.
    const p = container.querySelector('p') as HTMLElement
    const own = document.createElement('font')
    own.textContent = 'x'
    const text = p.lastChild as Text
    p.replaceChild(own, text)
    await seen()
    text.nodeValue = 'later'
    expect(p.contains(text)).toBe(false)
    p.replaceChild(text, own)
  })
})
