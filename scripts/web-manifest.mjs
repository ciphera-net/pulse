/**
 * The dashboard's web manifest, for the edition being built (Community Edition plan §19). Cloud's names the app "Pulse
 * Analytics", the Community Edition's "Pulse Community Edition" (since 11-12-2026); every other field is the same.
 *
 * Both builds serve public/ as it is, and the Community Edition's image is built from the tree the release export writes
 * from this repository, so a manifest kept in git could carry one name only. next.config.ts therefore writes
 * public/manifest.json for its edition each time it loads, as it writes public/build-id.json, and the file is a build
 * output (.gitignore). Every page keeps naming it at /manifest.json (lib/root-metadata.ts), in both editions.
 *
 * The names are each edition's SITE_NAME (lib/root-metadata.ts, community/lib/root-metadata.ts):
 * __tests__/web-manifest.test.ts keeps them equal.
 */

/** The app's name in each edition's manifest. */
export const MANIFEST_NAMES = Object.freeze({ cloud: 'Pulse Analytics', community: 'Pulse Community Edition' })

/** The manifest for `edition`, 'cloud' or 'community' (scripts/community-edition.mjs, buildEdition). */
export function webManifest(edition) {
  if (edition !== 'cloud' && edition !== 'community') {
    throw new Error(`webManifest: the edition is "cloud" or "community", not ${JSON.stringify(edition)}`)
  }
  return {
    name: MANIFEST_NAMES[edition],
    short_name: 'Pulse',
    description: 'Privacy-friendly website analytics',
    start_url: '/',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#FD5E0F',
    icons: [
      { src: '/icon-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
  }
}

/** The file as written: two-space JSON and a final newline, Cloud's byte for byte the file git held until 11-12-2026. */
export function webManifestText(edition) {
  return `${JSON.stringify(webManifest(edition), null, 2)}\n`
}
