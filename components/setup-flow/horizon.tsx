// The approved sign-up page's horizon: id-frontend components/pulse-signup/horizon.tsx (branch pulse-signup, 01a0ee2),
// copied to the character, with ONE change made on the lab (03-12-2026): the scene's box is a parameter (`reach`).
// With the default reach every number below is the sign-up page's own, so a page that passes none draws what that
// page draws. Why: the box is sized from the device, and a screen whose device is not centred and page-wide (the
// setup screen) showed the box's edge inside the window (scene-edge-check.cjs holds it).

/**
 * The horizon of pulse.ciphera.net's home page, behind the device on the Pulse sign-up page. A copy of pulse-website
 * components/overhaul/Horizon.tsx (ported there from ciphera.net); the drawing is unchanged. Its motion rules are
 * HORIZON_CSS below, a copy of pulse-website styles/globals.css (`hz-*`): the rim draws once and the glow rises, then
 * breathes.
 *
 * The scene is drawn in the device's units (its width is 1000), inside the device's own box, so the rim sits the same
 * distance above the device at every width. Nothing inside an SVG is animated but the rim's one-time draw: the glows
 * rise and breathe on plain wrapper elements, which a browser fades as a layer.
 */

export const HORIZON_CSS = `
.hz-rim { stroke-dasharray: 1; stroke-dashoffset: 1; animation: hz-draw 2.2s cubic-bezier(0.32, 0.72, 0, 1) 0.15s both; }
.hz-glow { opacity: 0; will-change: opacity; animation: hz-rise 2.8s cubic-bezier(0.32, 0.72, 0, 1) 0.45s both, hz-breathe 9s ease-in-out 3.3s infinite alternate; }
@keyframes hz-draw { to { stroke-dashoffset: 0; } }
@keyframes hz-rise { to { opacity: 1; } }
@keyframes hz-breathe { from { opacity: 1; } to { opacity: 0.78; } }
@media (prefers-reduced-motion: reduce) {
  .hz-rim, .hz-glow { animation: none !important; }
  .hz-rim { stroke-dashoffset: 0; }
  .hz-glow { opacity: 1; }
}
`

/**
 * How far the scene's box reaches beyond the device, in device units (the device is 1000 wide, its top-left corner at
 * 0,0): `left` and `right` from the device's two sides, `up` and `down` from its top edge.
 */
export interface HorizonReach {
  left: number
  right: number
  up: number
  down: number
}

/**
 * The sign-up page's box: x from -1100 to 2100, y from -1800 to 1300. Its device is centred and nearly as wide as the
 * page, so 110% of the device to each side ends far outside any window.
 */
export const HORIZON_REACH: HorizonReach = { left: 1100, right: 1100, up: 1800, down: 1300 }

/** Where the light on the rim and on the glows runs from and to: the sign-up page's box, whatever the reach. */
const LIGHT = { from: -1100, to: 2100 }

/** The planet: a circle under the device whose rim tops out 70 units (7% of the device's width) above its top edge. */
const R = 1800
const APEX = -70
const CX = 500
const CY = APEX + R
/** How far the haze reaches beyond the rim: past the top of the page, fading as it climbs. */
const SPREAD = 1250

export function HorizonScene({ reach = HORIZON_REACH }: { reach?: HorizonReach }) {
  const VB = { x: -reach.left, y: -reach.up, w: reach.left + 1000 + reach.right, h: reach.up + reach.down }
  const at = (x: number) => Math.acos((x - CX) / R)
  // The rim is the planet's upper arc. A box wider than the planet shows the planet's own limb: the arc then starts
  // and ends where the circle does (beyond it there is no angle to take).
  const t0 = -at(Math.max(VB.x, CX - R))
  const t1 = -at(Math.min(VB.x + VB.w, CX + R))
  const p0 = [CX + R * Math.cos(t0), CY + R * Math.sin(t0)]
  const p1 = [CX + R * Math.cos(t1), CY + R * Math.sin(t1)]
  const arc = `M ${p0[0].toFixed(1)} ${p0[1].toFixed(1)} A ${R} ${R} 0 0 1 ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`
  const k = R / (R + SPREAD)
  const region = { x: VB.x - 200, y: VB.y - 200, width: VB.w + 400, height: VB.h + 400 }
  const box = `${VB.x} ${VB.y} ${VB.w} ${VB.h}`
  // The mask both glows use: light from the right, so the glow fades towards the left. Each SVG carries its own copy
  // under its own ids, because an id must be unique in the document.
  const mask = (id: string) => (
    <>
      <linearGradient id={`${id}-light`} gradientUnits="userSpaceOnUse" x1={-300} y1={0} x2={2100} y2={0}>
        <stop offset="0" stopColor="#fff" stopOpacity="0.1" />
        <stop offset="0.45" stopColor="#fff" stopOpacity="0.36" />
        <stop offset="0.8" stopColor="#fff" stopOpacity="0.8" />
        <stop offset="1" stopColor="#fff" stopOpacity="1" />
      </linearGradient>
      {/* User-space region: the default (the path's box ±10%) clips a blurred glow into a hard band. */}
      <mask id={id} maskUnits="userSpaceOnUse" {...region}>
        <rect x={VB.x} y={VB.y} width={VB.w} height={VB.h} fill={`url(#${id}-light)`} />
      </mask>
    </>
  )
  // Every layer is the same box, stacked: the first sets the height, the rest lie over it.
  const LAYER = 'absolute inset-0 block h-full w-full'
  return (
    <div
      aria-hidden="true"
      data-hero-horizon=""
      className="pointer-events-none absolute top-0"
      style={{ left: `${-reach.left / 10}%`, width: `${VB.w / 10}%` }}
    >
      <div className="relative" style={{ transform: `translateY(${(VB.y / VB.h) * 100}%)` }}>
        {/* The back glow: the haze over the planet and the flare on the right. Rises and breathes as one layer. */}
        <div className="hz-glow">
          <svg viewBox={box} className="block h-auto w-full">
            <defs>
              <radialGradient id="hz-haze" gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={R + SPREAD}>
                <stop offset={k} stopColor="#FD5E0F" stopOpacity="0.6" />
                <stop offset={k + (1 - k) * 0.06} stopColor="#E54E00" stopOpacity="0.32" />
                <stop offset={k + (1 - k) * 0.24} stopColor="#7A2300" stopOpacity="0.13" />
                <stop offset={k + (1 - k) * 0.6} stopColor="#4A1500" stopOpacity="0.06" />
                <stop offset="1" stopColor="#3A1000" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="hz-flare" cx="50%" cy="50%" r="50%">
                <stop offset="0" stopColor="#FFC58F" stopOpacity="0.5" />
                <stop offset="0.5" stopColor="#FD5E0F" stopOpacity="0.16" />
                <stop offset="1" stopColor="#FD5E0F" stopOpacity="0" />
              </radialGradient>
              {mask('hz-mask-back')}
            </defs>
            <circle cx={CX} cy={CY} r={R + SPREAD} fill="url(#hz-haze)" mask="url(#hz-mask-back)" />
            <ellipse cx={1720} cy={280} rx={440} ry={300} fill="url(#hz-flare)" />
          </svg>
        </div>
        {/* The planet's dark disc. Still. */}
        <svg viewBox={box} className={LAYER}>
          <defs>
            <radialGradient id="hz-disc" gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={R}>
              <stop offset="0" stopColor="#040404" />
              <stop offset="0.9" stopColor="#060606" />
              <stop offset="0.975" stopColor="#0B0806" />
              <stop offset="1" stopColor="#1C0D05" />
            </radialGradient>
          </defs>
          <circle cx={CX} cy={CY} r={R} fill="url(#hz-disc)" />
        </svg>
        {/* The front glow: the blurred light along the rim. Rises and breathes as one layer. */}
        <div className={`hz-glow ${LAYER}`}>
          <svg viewBox={box} className="block h-full w-full">
            <defs>
              {mask('hz-mask-front')}
              <clipPath id="hz-inside">
                <circle cx={CX} cy={CY} r={R} />
              </clipPath>
              <filter id="hz-b1" filterUnits="userSpaceOnUse" {...region}>
                <feGaussianBlur stdDeviation="9" />
              </filter>
              <filter id="hz-b2" filterUnits="userSpaceOnUse" {...region}>
                <feGaussianBlur stdDeviation="38" />
              </filter>
            </defs>
            <path d={arc} fill="none" stroke="#FD7A2F" strokeOpacity="0.32" strokeWidth="70" filter="url(#hz-b2)" mask="url(#hz-mask-front)" />
            <path d={arc} fill="none" stroke="#FD7A2F" strokeOpacity="0.55" strokeWidth="14" filter="url(#hz-b1)" mask="url(#hz-mask-front)" />
            <g clipPath="url(#hz-inside)">
              <path d={arc} fill="none" stroke="#FD5E0F" strokeOpacity="0.2" strokeWidth="46" filter="url(#hz-b1)" mask="url(#hz-mask-front)" />
            </g>
          </svg>
        </div>
        {/* The rim: drawn once, in an SVG of its own so its draw repaints nothing blurred. */}
        <svg viewBox={box} className={LAYER}>
          <defs>
            <linearGradient id="hz-rim-fill" gradientUnits="userSpaceOnUse" x1={LIGHT.from} y1={0} x2={LIGHT.to} y2={0}>
              <stop offset="0" stopColor="#8A2A00" stopOpacity="0.25" />
              <stop offset="0.45" stopColor="#C2410C" stopOpacity="0.6" />
              <stop offset="0.7" stopColor="#FD5E0F" stopOpacity="0.95" />
              <stop offset="0.86" stopColor="#FFB36B" />
              <stop offset="1" stopColor="#FFF1E0" />
            </linearGradient>
          </defs>
          <path className="hz-rim" d={arc} pathLength={1} fill="none" stroke="url(#hz-rim-fill)" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
        {/* The grain over everything. Still. */}
        <svg viewBox={box} className={LAYER}>
          <defs>
            <filter id="hz-grain">
              <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" stitchTiles="stitch" />
              <feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.9 0" />
            </filter>
          </defs>
          <rect x={VB.x} y={VB.y} width={VB.w} height={VB.h} filter="url(#hz-grain)" opacity="0.045" />
        </svg>
      </div>
    </div>
  )
}

/** The light the horizon catches, high on the right as on ciphera.net, so the glow runs up behind the header. Anchored to
 *  the hero section, not the device: it belongs to the page's top-right corner at every width. */
export function HorizonLight() {
  return (
    <div
      aria-hidden="true"
      className="hz-glow pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(55%_70%_at_88%_0%,rgba(253,94,15,0.16),rgba(122,35,0,0.06)_48%,transparent_78%)]"
    />
  )
}
