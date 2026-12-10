import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { SWRConfig } from 'swr'
import type { ReactNode } from 'react'
import type { PagePreview } from '@/lib/api/page-preview'

// The setup screens' picture (06-12-2026). A screen opens seconds after its site is added, before the site's first
// picture is drawn, and the picture read answered once and kept that answer for five minutes: the screen showed the
// site's name and icon for as long as it stayed open. This drives the REAL swr through usePagePreview and the setup's
// asking, against a mocked page-preview endpoint, on fake timers.
const endpoint = vi.hoisted(() => ({ answer: null as PagePreview | null, fails: false, calls: 0 }))
vi.mock('@/lib/api/page-preview', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/lib/api/page-preview')>()
  return {
    ...mod,
    getPagePreview: async () => {
      endpoint.calls += 1
      if (endpoint.fails) throw Object.assign(new Error('Internal Server Error'), { status: 500 })
      return endpoint.answer
    },
  }
})

import { usePagePreview } from '@/lib/swr/dashboard'
import { PICTURE_ASK, useAskForPictureUntilTaken } from '../site-wiring'

const PICTURE: PagePreview = {
  screenshot: 'data:image/webp;base64,AAAA',
  width: 1280,
  height: 620,
  strategy: 'desktop',
  checked_at: '2026-12-06T13:20:00Z',
}

function Panel({ siteId }: { siteId: string }) {
  const preview = usePagePreview(siteId)
  useAskForPictureUntilTaken(preview)
  return <p data-testid="picture">{preview.data?.screenshot ? 'capture' : 'none'}</p>
}

const isolated = (children: ReactNode) => <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

const shown = () => document.querySelector('[data-testid="picture"]')?.textContent

let visibility: DocumentVisibilityState = 'visible'

beforeEach(() => {
  vi.useFakeTimers()
  endpoint.answer = null
  endpoint.fails = false
  endpoint.calls = 0
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('the setup screens ask for the picture until it is taken', () => {
  it('shows a picture drawn after the screen opened, then stops asking', async () => {
    const { unmount } = render(isolated(<Panel siteId="pic-later" />))
    await wait(0)
    expect(shown()).toBe('none')
    expect(endpoint.calls).toBe(1)

    await wait(PICTURE_ASK.fastMs)
    expect(endpoint.calls).toBe(2)
    expect(shown()).toBe('none')

    endpoint.answer = PICTURE
    await wait(PICTURE_ASK.fastMs)
    expect(endpoint.calls).toBe(3)
    expect(shown()).toBe('capture')

    await wait(10 * 60_000)
    expect(endpoint.calls).toBe(3)
    unmount()
  })

  it('asks every 3 seconds for a minute, then every 30 seconds, and stops after 20 minutes', async () => {
    const { unmount } = render(isolated(<Panel siteId="pic-never" />))
    await wait(0)
    expect(endpoint.calls).toBe(1)

    await wait(PICTURE_ASK.fastForMs)
    const fast = PICTURE_ASK.fastForMs / PICTURE_ASK.fastMs
    expect(endpoint.calls).toBe(1 + fast)

    await wait(PICTURE_ASK.slowMs)
    expect(endpoint.calls).toBe(2 + fast)

    await wait(PICTURE_ASK.stopAfterMs)
    const atStop = endpoint.calls
    expect(atStop).toBe(1 + fast + (PICTURE_ASK.stopAfterMs - PICTURE_ASK.fastForMs) / PICTURE_ASK.slowMs)
    await wait(60 * 60_000)
    expect(endpoint.calls).toBe(atStop)
    unmount()
  })

  it('does not ask while the tab is hidden, and asks again once it is shown', async () => {
    const { unmount } = render(isolated(<Panel siteId="pic-hidden" />))
    await wait(0)
    expect(endpoint.calls).toBe(1)

    visibility = 'hidden'
    await wait(3 * PICTURE_ASK.fastMs)
    expect(endpoint.calls).toBe(1)

    visibility = 'visible'
    endpoint.answer = PICTURE
    await wait(PICTURE_ASK.fastMs)
    expect(endpoint.calls).toBe(2)
    expect(shown()).toBe('capture')
    unmount()
  })

  it('asks again after a failed answer', async () => {
    endpoint.fails = true
    const { unmount } = render(isolated(<Panel siteId="pic-fails" />))
    await wait(0)
    expect(shown()).toBe('none')

    endpoint.fails = false
    endpoint.answer = PICTURE
    await wait(PICTURE_ASK.fastMs)
    expect(shown()).toBe('capture')
    unmount()
  })

  it('never asks again for a site that has its picture', async () => {
    endpoint.answer = PICTURE
    const { unmount } = render(isolated(<Panel siteId="pic-had" />))
    await wait(0)
    expect(shown()).toBe('capture')
    await wait(5 * 60_000)
    expect(endpoint.calls).toBe(1)
    unmount()
  })

  it('stops asking when the screen closes', async () => {
    const { unmount } = render(isolated(<Panel siteId="pic-closed" />))
    await wait(0)
    unmount()
    await wait(60_000)
    expect(endpoint.calls).toBe(1)
  })
})
