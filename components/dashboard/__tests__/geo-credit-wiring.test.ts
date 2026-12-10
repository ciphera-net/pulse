import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'

// Source-level pins for the credit the places owe their source (components/dashboard/GeoCredit.tsx): the Community
// Edition's image carries DB-IP's database, whose terms ask for a link back on every page that shows its results
// (plan §24 C). Each view below shows places; dropping the credit from one leaves every component
// test green while that page stops meeting the licence.
const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf8')

describe('every view that lists places carries the credit', () => {
  it("the location card, in its footer row beside the page numbers, on every tab", () => {
    expect(read('components/dashboard/Locations.tsx')).toMatch(/<CardPager[^>]*label=\{activeTab\} \/>\n\s+<GeoCredit \/>\n\s+<\/CardFooter>/)
  })

  it("the visitors list, in its footer row", () => {
    expect(read('components/visitors/list/VisitorsList.tsx')).toMatch(/<CardPager[^>]*label="visitors" \/>\n\s+<GeoCredit \/>\n\s+<\/CardFooter>/)
  })

  it("a visitor's details, under the profile, only where a credit is owed", () => {
    expect(read('app/sites/[id]/visitors/[key]/page.tsx')).toMatch(/\{GEO_CREDIT && \(\n\s+<div className="px-4 pb-2\.5">\n\s+<GeoCredit \/>/)
  })

  it('the footer row is the positioned box the credit is pinned to from the sm breakpoint up', () => {
    expect(read('lib/dashboard/frame.tsx')).toMatch(/className="relative mt-3\.5 flex h-6 shrink-0 items-center gap-3 empty:hidden" data-testid="card-footer"/)
  })
})
