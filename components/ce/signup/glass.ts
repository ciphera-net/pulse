// pulse.ciphera.net's own glass colour (pulse-website components/overhaul/PulseHeader.tsx, SURFACE and PANEL),
// shared by the Pulse sign-up page and the Pulse sign-in (components/pulse-signin/): whatever stands in front of the
// horizon is glass (the look approved on 02-12-2026), solid and without a blur since 10-12-2026 (R54: every live
// blur flickered on macOS in Low Power Mode; styles/globals.css).
export const GLASS_SURFACE = 'border border-white/[0.08] bg-[#0f0f0f]'
export const GLASS_PANEL = 'border border-white/[0.08] bg-[#0f0f0f]'

/** A sheet in front of the horizon: the glass surface, with a soft shadow that sets it off the scene behind it. */
export const SHEET = `${GLASS_SURFACE} max-w-[512px] px-8 pb-8 pt-9 shadow-[0_30px_80px_-24px_rgba(0,0,0,0.75)]`

/** Inside a glass sheet a pane is lighter glass with the ink's hairline (the phrase's blocks, the site's card). */
export const GLASS_PANE = 'border border-white/[0.08] bg-white/[0.05]'
