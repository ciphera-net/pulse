import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { getIntegration, integrations } from '@/lib/integrations'
import { installPatch, PATCH_PLATFORMS } from '@/lib/install-patch'

// Step 8 on the setup's "I add it myself" (R199 to R201, R233 to R235; the look round's O3 and its words):
// a code framework gets the file in the code block with "Download as a patch" and "Copy the terminal command" in its
// foot, the floor above, its question where it has one, and its layout steps one click away; Docusaurus keeps its
// plugin first; every other platform keeps its steps with nothing about a patch. Nothing here reaches a server: the
// address client is mocked, and the download is a Blob the page makes itself.
vi.mock('@/lib/api/site-address', () => ({ changeSiteAddress: vi.fn() }))
const toastSuccess = vi.fn()
const toastError = vi.fn()
vi.mock('@ciphera-net/facet', async () => ({
  ...(await vi.importActual<typeof import('@ciphera-net/facet')>('@ciphera-net/facet')),
  toast: { success: (m: string) => toastSuccess(m), error: (m: string) => toastError(m) },
}))

import { SelfRoute } from '../routes'
import type { FlowSite } from '../data'
import type { SetupFlow } from '../state'

const KEY = '0123456789abcdef'
const SITE: FlowSite = { id: '11111111-0000-0000-0000-000000000001', domain: 'example.com', name: 'Example', siteKey: KEY }

function flowFor(platformId: string | null): SetupFlow {
  const platform = platformId ? getIntegration(platformId)! : null
  return {
    route: 'self',
    setRoute: vi.fn(),
    platform,
    detected: platform,
    setPlatform: vi.fn(),
    check: undefined,
    checking: false,
    look: vi.fn(),
    asked: false,
    nextLook: 42,
    limit: null,
    live: false,
    seen: { local: false, other: null },
  }
}

function draw(platformId: string | null) {
  const onCopy = vi.fn()
  render(<SelfRoute site={SITE} flow={flowFor(platformId)} onCopy={onCopy} />)
  return { onCopy }
}

const steps = () => [...document.querySelectorAll('ol > li')].map((li) => li.querySelector('p')!.textContent)
const text = () => document.body.textContent ?? ''
const block = () => document.querySelector('[data-install-file] pre')!.textContent
const label = () => document.querySelector('[data-install-file] .text-micro-label')!.textContent
const chosen = () => screen.getByRole('radiogroup').querySelector('[aria-checked="true"]')!.textContent
const floor = () => document.querySelector('[data-install-file-floor]')!.textContent
const apply = () => document.querySelector('[data-install-file-apply]')!.textContent

const writeText = vi.fn()
beforeEach(() => {
  toastSuccess.mockReset()
  toastError.mockReset()
  writeText.mockReset().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('a framework with a file (R199, R201)', () => {
  it('Next.js: the step, the floor, the src question with No chosen, the file, its two actions, the line and the link', () => {
    draw('nextjs')
    expect(steps()).toEqual(['Add this file to your project.', 'Deploy the site. Pulse sees the script by itself.'])
    expect(floor()).toBe('This file needs Next.js 15.3 or newer. It adds the script only in a production build.')
    expect(screen.getByRole('radiogroup', { name: 'Does your project have a src folder?' })).toBeTruthy()
    expect(chosen()).toBe('No')
    const p = installPatch('nextjs', 'example.com', KEY, 'no')!
    expect(label()).toBe('instrumentation-client.js')
    expect(block()).toBe(p.text)
    const foot = document.querySelector('[data-copy-block-foot]') as HTMLElement
    expect([...foot.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Download as a patch', 'Copy the terminal command'])
    expect(apply()).toBe(
      "Apply the patch or paste the command in your site's folder. If your project already has instrumentation-client.ts or .js, add these lines to it instead.",
    )
    expect(screen.getByRole('button', { name: 'Add the tag to your layout yourself' })).toBeTruthy()
    // The file names in the line and the question are code, in the code face.
    const codes = [...document.querySelectorAll('[data-install-file] span.font-mono')].map((s) => s.textContent)
    expect(codes).toEqual(['src', 'instrumentation-client.ts', '.js'])
  })

  it('SvelteKit: one file name for every project, so no question', () => {
    draw('svelte')
    expect(steps()[0]).toBe('Add this file to your project.')
    expect(floor()).toBe('This file needs SvelteKit 1.0 or newer. It adds the script only in a production build.')
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(label()).toBe('src/hooks.client.js')
    expect(block()).toBe(installPatch('svelte', 'example.com', KEY)!.text)
    expect(apply()).toBe(
      "Apply the patch or paste the command in your site's folder. If your project already has src/hooks.client.ts or .js, add these lines to it instead.",
    )
    expect(screen.getByRole('button', { name: 'Add the tag to your layout yourself' })).toBeTruthy()
  })

  it('Nuxt: the app folder question with Yes chosen (R235), and No for the plugins folder of Nuxt 3', () => {
    draw('nuxt')
    expect(screen.getByRole('radiogroup', { name: 'Does your project have an app folder?' })).toBeTruthy()
    expect(chosen()).toBe('Yes')
    expect(floor()).toBe('This file needs Nuxt 3.7 or newer. It adds the script only in a production build.')
    expect(label()).toBe('app/plugins/pulse-analytics.js')
    // Pulse names the plugin itself, so no project has it before: the line says where to run it, and no more.
    expect(apply()).toBe("Apply the patch or paste the command in your site's folder.")
    fireEvent.click(screen.getByRole('radio', { name: 'No' }))
    expect(chosen()).toBe('No')
    expect(label()).toBe('plugins/pulse-analytics.js')
    expect(block()).toBe(installPatch('nuxt', 'example.com', KEY, 'no')!.text)
  })

  it('Gatsby: gatsby-ssr.js, no question', () => {
    draw('gatsby')
    expect(floor()).toBe('This file needs Gatsby 2.0 or newer. It adds the script only in a production build.')
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(label()).toBe('gatsby-ssr.js')
    expect(apply()).toBe(
      "Apply the patch or paste the command in your site's folder. If your project already has gatsby-ssr.tsx or .js, add these lines to it instead.",
    )
  })

  it('Remix and React Router: the question with React Router 7 chosen (R235), the floor following the answer', () => {
    draw('remix')
    expect(screen.getByRole('radiogroup', { name: 'Remix 2 or React Router 7?' })).toBeTruthy()
    expect([...screen.getByRole('radiogroup').querySelectorAll('[role="radio"]')].map((b) => b.textContent)).toEqual(['Remix 2', 'React Router 7'])
    expect(chosen()).toBe('React Router 7')
    expect(floor()).toBe('This file needs React Router 7.0 or newer. It adds the script only in a production build.')
    expect(label()).toBe('app/entry.client.jsx')
    expect(block()).toContain('<HydratedRouter />')
    fireEvent.click(screen.getByRole('radio', { name: 'Remix 2' }))
    expect(floor()).toBe('This file needs Remix 2.0 or newer. It adds the script only in a production build.')
    expect(block()).toBe(installPatch('remix', 'example.com', KEY, 'remix2')!.text)
    expect(block()).toContain('<RemixBrowser />')
    expect(apply()).toBe(
      "Apply the patch or paste the command in your site's folder. If your project already has app/entry.client.tsx or .jsx, add these lines to it instead.",
    )
  })

  it('Next.js with a src folder: the label, the file and both actions move to src/ together', async () => {
    draw('nextjs')
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    expect(chosen()).toBe('Yes')
    const p = installPatch('nextjs', 'example.com', KEY, 'yes')!
    expect(label()).toBe('src/instrumentation-client.js')
    expect(block()).toBe(p.text)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy the terminal command' }))
    })
    expect(writeText).toHaveBeenCalledWith(p.command)
    expect(p.command).toContain('+++ b/src/instrumentation-client.js')
  })

  it('answers each platform\'s question for that platform alone', () => {
    const flow = flowFor('nextjs')
    const { rerender } = render(<SelfRoute site={SITE} flow={flow} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Yes' }))
    rerender(<SelfRoute site={SITE} flow={{ ...flow, platform: getIntegration('nuxt')! }} />)
    expect(chosen()).toBe('Yes')
    fireEvent.click(screen.getByRole('radio', { name: 'No' }))
    rerender(<SelfRoute site={SITE} flow={flow} />)
    expect(chosen()).toBe('Yes')
    expect(label()).toBe('src/instrumentation-client.js')
  })
})

describe('Docusaurus: the plugin first, the file second (R201)', () => {
  it('keeps the plugin step and its link, and adds the file inside it, with no layout link', () => {
    draw('docusaurus')
    const docusaurus = getIntegration('docusaurus')!
    expect(steps()).toEqual([docusaurus.snippet!.note, 'Publish your site. Pulse sees the script by itself.'])
    const first = document.querySelector('ol > li') as HTMLElement
    const plugin = within(first).getByRole('link', { name: /View on npm/ })
    expect(plugin.getAttribute('href')).toBe(docusaurus.snippet!.cta!.url)
    const file = first.querySelector('[data-install-file]') as HTMLElement
    // The plugin's link comes first, then the file.
    expect(plugin.compareDocumentPosition(file) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(floor()).toBe(
      "If you'd rather not install the plugin, add this file instead. It needs Docusaurus 2.0 or newer and adds the script only in a production build.",
    )
    expect(label()).toBe('src/theme/Root.js')
    expect(block()).toBe(installPatch('docusaurus', 'example.com', KEY)!.text)
    expect(apply()).toBe(
      "Apply the patch or paste the command in your site's folder. If your project already has src/theme/Root.js, add the <Head> part to it instead.",
    )
    expect(screen.queryByRole('button', { name: 'Add the tag to your layout yourself' })).toBeNull()
  })
})

describe('the two actions in the block\'s foot (R200, R233)', () => {
  it('"Copy the terminal command" copies the command, reads "Copied" and says so in the toast', async () => {
    vi.useFakeTimers()
    try {
      const { onCopy } = draw('nextjs')
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Copy the terminal command' }))
      })
      expect(writeText).toHaveBeenCalledWith(installPatch('nextjs', 'example.com', KEY, 'no')!.command)
      expect(toastSuccess).toHaveBeenCalledWith('Command copied to clipboard')
      expect(screen.getByRole('button', { name: 'Copied' })).toBeTruthy()
      expect(onCopy).toHaveBeenCalledTimes(1)
      act(() => {
        vi.advanceTimersByTime(2000)
      })
      expect(screen.getByRole('button', { name: 'Copy the terminal command' })).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says so when the browser refuses the clipboard, and never says "Copied"', async () => {
    writeText.mockRejectedValue(new Error('denied'))
    const { onCopy } = draw('svelte')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy the terminal command' }))
    })
    expect(toastError).toHaveBeenCalledWith("Couldn't copy the command. Try again.")
    expect(toastSuccess).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull()
    expect(onCopy).not.toHaveBeenCalled()
  })

  it('"Download as a patch" hands the browser the patch itself, named for the site and the platform', async () => {
    const blobs: Blob[] = []
    const create = vi.fn((b: Blob) => {
      blobs.push(b)
      return 'blob:pulse-proof'
    })
    const revoke = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: create, configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revoke, configurable: true })
    const clicks: { href: string; download: string; inPage: boolean }[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ href: this.getAttribute('href') ?? '', download: this.download, inPage: document.body.contains(this) })
    })
    vi.useFakeTimers()
    try {
      const { onCopy } = draw('gatsby')
      fireEvent.click(screen.getByRole('button', { name: 'Download as a patch' }))
      const p = installPatch('gatsby', 'example.com', KEY)!
      expect(clicks).toEqual([{ href: 'blob:pulse-proof', download: 'pulse-example.com-gatsby.patch', inPage: true }])
      expect(blobs).toHaveLength(1)
      expect(await blobs[0].text()).toBe(p.diff)
      expect(onCopy).toHaveBeenCalledTimes(1)
      // The link is gone from the page, and the address is let go once the browser has the file.
      expect(document.querySelectorAll('a[download]')).toHaveLength(0)
      expect(revoke).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1000)
      expect(revoke).toHaveBeenCalledWith('blob:pulse-proof')
    } finally {
      vi.useRealTimers()
    }
  })

  it('the block\'s own Copy copies the file, with the setup\'s own toast', async () => {
    const { onCopy } = draw('nextjs')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy instrumentation-client.js' }))
    })
    expect(writeText).toHaveBeenCalledWith(installPatch('nextjs', 'example.com', KEY, 'no')!.text)
    expect(toastSuccess).toHaveBeenCalledWith('Script copied to clipboard')
    expect(onCopy).toHaveBeenCalledTimes(1)
  })

  it('the download, the command and the block carry the same bytes', async () => {
    draw('remix')
    const p = installPatch('remix', 'example.com', KEY, 'rr7')!
    expect(block()).toBe(p.text)
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy the terminal command' }))
    })
    const command = writeText.mock.calls[0][0] as string
    expect(command).toBe(`git apply <<'PULSE'\n${p.diff}PULSE\n`)
    expect(p.diff.split('\n').slice(5, -1).map((l) => l.slice(1)).join('\n') + '\n').toBe(block())
  })
})

describe('the layout steps, one click away (R201)', () => {
  it('opens today\'s steps for the same platform, with the tag in the layout and nothing about a patch', () => {
    draw('nextjs')
    fireEvent.click(screen.getByRole('button', { name: 'Add the tag to your layout yourself' }))
    expect(steps()).toEqual([
      'Open app/layout.tsx in your project.',
      "Add the script inside the body, after the page's content.",
      'Deploy the site. Pulse sees the script by itself.',
    ])
    expect(text()).toContain(`data-site-key="${KEY}"`)
    expect(text()).not.toContain('Download as a patch')
    expect(text()).not.toContain('Copy the terminal command')
  })
})

describe('a platform without a file keeps its steps, with nothing about a patch', () => {
  const plain = ['react', 'vue', 'angular', 'hugo', 'jekyll', 'eleventy', 'wordpress', 'astro']
  it.each([...plain, null])('%s', (id) => {
    draw(id)
    for (const words of ['Download as a patch', 'Copy the terminal command', 'Add this file to your project.', 'Add the tag to your layout yourself', 'patch']) {
      expect(text()).not.toContain(words)
    }
    expect(document.querySelector('[data-install-file]')).toBeNull()
    expect(document.querySelector('[data-copy-block-foot]')).toBeNull()
  })
  it('covers every registry platform without a template', () => {
    const without = integrations.filter((i) => !(PATCH_PLATFORMS as readonly string[]).includes(i.id))
    expect(without.length).toBeGreaterThan(20)
    for (const i of without) {
      cleanup()
      draw(i.id)
      expect(document.querySelector('[data-install-file]')).toBeNull()
    }
  })
})
