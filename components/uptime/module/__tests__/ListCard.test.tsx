import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ListCard, type LRow } from '../ListCard'

// The Uptime module's lists and a popup's card (R62, R70: the incident popup's "Checks during it" box ends after its
// rows). MUST FAIL ON: a popup's card on one page padded with empty rows under a short list; a card that pages not
// keeping a full page's height while it pages; a dashboard block losing the empty slots that keep its foot still.

const rows = (n: number): LRow[] => Array.from({ length: n }, (_, i) => ({ key: `r${i}`, name: `Row ${i}`, bar: 1, values: [i], shown: [String(i)] }))
const blanks = () => document.querySelectorAll('[data-uptime-block="during"] div[aria-hidden="true"].h-9').length
const shown = () => document.querySelectorAll('[data-uptime-block="during"] [data-uptime-row]').length
const card = (n: number, frame: 'card' | 'block' = 'card') =>
  render(<ListCard id="during" name="Checks during it" cols={[{ key: 'code', label: 'Code' }]} rows={rows(n)} own label="checks" state={null} frame={frame} />)

describe('a list card', () => {
  it("ends a popup's card after its rows when they fit on one page", () => {
    card(3)
    expect(shown()).toBe(3)
    expect(blanks()).toBe(0)
  })

  it("keeps a full page's height while a popup's card pages", async () => {
    card(9)
    expect(shown()).toBe(7)
    expect(blanks()).toBe(0)
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    // The cascade lets the first page leave before the second comes in (components/dashboard/Cascade.tsx).
    await waitFor(() => expect(shown()).toBe(2))
    expect(blanks()).toBe(5)
  })

  it("keeps a dashboard block's empty slots under a short page", () => {
    card(3, 'block')
    expect(shown()).toBe(3)
    expect(blanks()).toBe(4)
  })
})
