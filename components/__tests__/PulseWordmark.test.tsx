import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

afterEach(() => {
  vi.resetModules()
  vi.doUnmock('@/lib/edition')
})

// * The wordmark reads EDITION_CAPTION from whichever edition file the build loads; each case loads it with one of them.
async function loadIn(edition: 'cloud' | 'community') {
  if (edition === 'community') vi.doMock('@/lib/edition', async () => await import('@/community/lib/edition'))
  return import('../PulseWordmark')
}

describe('PulseWordmark in Cloud', () => {
  it('is the one span the logo always had, and the loading title is "Pulse"', async () => {
    const { PulseWordmark, PULSE_TITLE } = await loadIn('cloud')
    expect(renderToStaticMarkup(<PulseWordmark className="text-xl font-bold text-white" captionClassName="opacity-0" />)).toBe(
      '<span class="text-xl font-bold text-white">Pulse</span>',
    )
    expect(PULSE_TITLE).toBe('Pulse')
  })
})

describe('PulseWordmark in the Community Edition', () => {
  it('stacks "Community Edition" under the name, as picked (12 px, medium, grey, 3 px under it)', async () => {
    const { PulseWordmark } = await loadIn('community')
    expect(renderToStaticMarkup(<PulseWordmark className="text-lg font-bold tracking-tight text-white" />)).toBe(
      '<span class="flex flex-col">' +
        '<span class="text-lg font-bold tracking-tight text-white leading-[1.15]">Pulse</span>' +
        '<span class="mt-[3px] whitespace-nowrap text-xs font-medium leading-none text-neutral-400">Community Edition</span>' +
        '</span>',
    )
  })

  it("gives the caption the name's fade where the sidebar passes one", async () => {
    const { PulseWordmark } = await loadIn('community')
    const html = renderToStaticMarkup(<PulseWordmark className="text-xl opacity-0" captionClassName="transition-opacity opacity-0" />)
    expect(html).toContain('<span class="text-xl opacity-0 leading-[1.15]">Pulse</span>')
    expect(html).toContain('text-neutral-400 transition-opacity opacity-0">Community Edition</span>')
  })

  it('names the edition on the one line of the loading screen', async () => {
    const { PULSE_TITLE } = await loadIn('community')
    expect(PULSE_TITLE).toBe('Pulse Community Edition')
  })
})
