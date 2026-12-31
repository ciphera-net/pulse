import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { Switcher, Toggle } from '@ciphera-net/facet'

// High contrast (styles/globals.css, `forced-colors: active`): the system takes the page's colours away, and the rules
// there give back what only a colour said. They find their elements by Facet's own markup and by marks our components
// carry, so a rule goes dead without a word when either changes. No test browser here paints that mode; what is held
// here is that every rule still finds what it is for. How it looks: tools/dashboard/contrast-pulse.mjs.

const root = join(__dirname, '../..')
const css = readFileSync(join(root, 'styles/globals.css'), 'utf8')
const rules = css.slice(css.indexOf('@media (forced-colors: active) {'))

describe('high contrast', () => {
  it('finds the open tab of a strip, and no other', () => {
    const { container } = render(<Switcher aria-label="View" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} value="b" onChange={() => {}} />)
    const selector = "[data-facet-switcher-thumb] ~ [role='radio'][aria-checked='true']"
    expect(rules).toContain(`${selector} {`)
    expect([...container.querySelectorAll(selector)].map((e) => e.textContent)).toEqual(['B'])
  })

  it('finds a switch, its thumb, and whether it is on', () => {
    const { container } = render(<><Toggle checked onChange={() => {}} aria-label="On" /><Toggle checked={false} onChange={() => {}} aria-label="Off" /></>)
    for (const [selector, names] of [
      ["button[role='switch']", ['On', 'Off']],
      ["button[role='switch'][aria-checked='true']", ['On']],
    ] as const) {
      expect(rules).toContain(`${selector} {`)
      expect(rules).toContain(`${selector} > span {`)
      expect([...container.querySelectorAll(selector)].map((e) => e.getAttribute('aria-label'))).toEqual(names)
      expect(container.querySelectorAll(`${selector} > span`)).toHaveLength(names.length)
    }
  })

  it('every mark a rule goes by is still on its component', () => {
    for (const [mark, files] of [
      ['data-heat-cell', ['components/dashboard/bottom/WeekHeat.tsx', 'components/uptime/module/SlowHeat.tsx']],
      ['data-heat-step', ['components/dashboard/bottom/WeekHeat.tsx', 'components/uptime/module/SlowHeat.tsx']],
      ['data-funnel-bar', ['components/funnels/deck/DeckParts.tsx', 'components/funnels/deck/OpenedFunnel.tsx']],
      ['data-search-tile', ['components/search/v2/KeywordsByPage.tsx']],
      ['data-deck-active-line', ['components/dashboard/CommandDeck.tsx']],
      ['data-range-day', ['components/ui/DateRangePicker.tsx']],
      ['data-legend-switch', ['components/dashboard/CommandDeck.tsx', 'components/search/v2/SearchDeck.tsx', 'components/uptime/module/Deck.tsx']],
      ['ut-b', ['components/uptime/module/StatusTiles.tsx']],
      ['idx-b', ['components/search/v2/IndexBlock.tsx']],
    ] as const) {
      expect(rules, mark).toMatch(new RegExp(`[.\\[]${mark}[\\]=,\\s]`))
      for (const file of files) expect(readFileSync(join(root, file), 'utf8'), `${file} ${mark}`).toContain(mark)
    }
  })

  it('stays inside its own mode', () => {
    expect(css.slice(0, css.indexOf('@media (forced-colors: active) {'))).not.toMatch(/\b(HighlightText|CanvasText|ButtonText|GrayText)\b/)
  })
})
