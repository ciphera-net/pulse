// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MANIFEST_NAMES, webManifest, webManifestText } from '../scripts/web-manifest.mjs'
import { SITE_NAME as CLOUD_NAME } from '@/lib/root-metadata'
import { SITE_NAME as COMMUNITY_NAME } from '@/community/lib/root-metadata'

/**
 * The web manifest per edition (scripts/web-manifest.mjs, since 11-12-2026): "Pulse Analytics" in Cloud, "Pulse
 * Community Edition" in that edition. Both serve public/ as it is, so next.config.ts writes public/manifest.json for the
 * edition it builds, and the file is no longer kept in git.
 */

// next.config.ts calls the PWA plugin and writes public/build-id.json and public/manifest.json when it is loaded.
vi.mock('@ducanh2912/next-pwa', () => ({ default: () => (config: unknown) => config }))
vi.mock('fs', async () => {
  const actual = await vi.importActual<typeof import('fs')>('fs')
  return { ...actual, writeFileSync: vi.fn() }
})

/** The file git held until 11-12-2026, byte for byte: Cloud's manifest must not change by one character. */
const CLOUD_FILE = `{
  "name": "Pulse Analytics",
  "short_name": "Pulse",
  "description": "Privacy-friendly website analytics",
  "start_url": "/",
  "display": "standalone",
  "background_color": "#ffffff",
  "theme_color": "#FD5E0F",
  "icons": [
    {
      "src": "/icon-192x192.png",
      "sizes": "192x192",
      "type": "image/png"
    },
    {
      "src": "/icon-512x512.png",
      "sizes": "512x512",
      "type": "image/png"
    }
  ]
}
`

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('the web manifest', () => {
  it("is Cloud's file as it was, byte for byte", () => {
    expect(webManifestText('cloud')).toBe(CLOUD_FILE)
  })

  it('names the app "Pulse Community Edition" in that edition, and changes nothing else', () => {
    const community = webManifest('community')
    expect(community.name).toBe('Pulse Community Edition')
    expect({ ...community, name: 'Pulse Analytics' }).toEqual(webManifest('cloud'))
    expect(webManifestText('community')).not.toContain('Pulse Analytics')
  })

  it("carries each edition's own product name, the one its metadata says", () => {
    expect(MANIFEST_NAMES.cloud).toBe(CLOUD_NAME)
    expect(MANIFEST_NAMES.community).toBe(COMMUNITY_NAME)
  })

  it('refuses an edition it does not know', () => {
    expect(() => webManifest('paid')).toThrow(/cloud.*community/)
  })

  it.each(['cloud', 'community'] as const)('is written to public/manifest.json by next.config.ts in the %s build', async (edition) => {
    vi.stubEnv('PULSE_EDITION', edition)
    const fs = await import('fs')
    const write = vi.mocked(fs.writeFileSync)
    write.mockClear()
    await import('../next.config')
    expect(write).toHaveBeenCalledWith('public/manifest.json', webManifestText(edition))
  })
})
