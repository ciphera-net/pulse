import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GLOW_BACK, GLOW_FRONT, GRAIN, HorizonScene, type HorizonReach } from '../horizon'
import { FOOT_REACH } from '../scene'
import { SETUP_REACH } from '../screens'

/**
 * 🔴 THE SETUP FLOW'S TWO GLOWS AND ITS GRAIN ARE PICTURES, AND NO SVG FILTER OR MASK COMES BACK (as on the live
 * sign-up page). As SVG, WebKit repaints them on the CPU and the move from the question to the setup screen showed no
 * frame for about 2.4 s. Nothing fails when one comes back: the page looks the same everywhere and stands still in one.
 * So this reads what each of the flow's two scenes renders.
 */
const draw = (reach: HorizonReach) => renderToStaticMarkup(createElement(HorizonScene, { reach })).replace(/&quot;/g, '"')
const SCENES: [string, HorizonReach][] = [
  ['the question\'s foot', FOOT_REACH],
  ['the setup screen', SETUP_REACH],
]

describe("the setup flow's horizon", () => {
  for (const [name, reach] of SCENES) {
    describe(name, () => {
      const html = draw(reach)
      const box = { x: -reach.left, y: -reach.up, w: reach.left + 1000 + reach.right, h: reach.up + reach.down }

      it('draws the two glows as pictures, each with its size, decoded off the main path and asked for last', () => {
        const imgs = html.match(/<img[^>]*>/g) ?? []
        expect(imgs).toHaveLength(2)
        for (const [img, glow] of [
          [imgs[0], GLOW_BACK],
          [imgs[1], GLOW_FRONT],
        ] as const) {
          expect(img).toContain(`src="${glow.src}"`)
          expect(img).toContain(`width="${glow.w}"`)
          expect(img).toContain(`height="${glow.h}"`)
          expect(img).toContain('alt=""')
          expect(img).toContain('decoding="async"')
          expect(img).toMatch(/fetchpriority="low"/i)
        }
      })

      it('lays each glow at its crop, in percent of the scene\'s box, and clips the box to itself', () => {
        for (const [key, glow] of [
          ['back', GLOW_BACK],
          ['front', GLOW_FRONT],
        ] as const) {
          const wrap = html.match(new RegExp(`<div[^>]*data-hz-glow="${key}"[^>]*>`))?.[0] ?? ''
          expect(wrap).toContain(`left:${((glow.crop.x - box.x) / box.w) * 100}%`)
          expect(wrap).toContain(`top:${((glow.crop.y - box.y) / box.h) * 100}%`)
          expect(wrap).toContain(`width:${(glow.crop.w / box.w) * 100}%`)
          expect(wrap).toContain(`height:${(glow.crop.h / box.h) * 100}%`)
          expect(wrap).toContain('hz-glow')
        }
        expect(html).toMatch(new RegExp(`<div class="relative overflow-clip" style="aspect-ratio:${box.w} / ${box.h}`))
      })

      it('draws the grain as one repeated tile, 100 units wide, at the filter\'s strength', () => {
        const grain = html.match(/<div[^>]*data-hz-grain[^>]*>/)?.[0] ?? ''
        expect(grain).toContain(`background-image:url("${GRAIN.src}")`)
        expect(grain).toContain(`background-size:${(100 / box.w) * 100}% auto`)
        expect(grain).toContain('opacity:0.045')
      })

      it('holds no SVG filter, mask or clip: WebKit draws those on the CPU for every frame of a move', () => {
        for (const costly of ['<filter', 'feGaussianBlur', 'feTurbulence', '<mask', ' mask=', ' filter=', '<clipPath']) {
          expect(html).not.toContain(costly)
        }
      })

      it('still draws the disc and the rim, and nothing else, as SVG, over the whole upper half of the planet', () => {
        expect(html.match(/<svg/g)).toHaveLength(2)
        expect(html).toContain('url(#hz-disc)')
        expect(html).toContain('class="hz-rim"')
        // Both boxes are wider than the planet (x -1300 to 2300): the rim runs from limb to limb.
        expect(html).toContain('d="M -1300.0 1730.0 A 1800 1800 0 0 1 2300.0 1730.0"')
      })
    })
  }

  it('covers what each glow paints inside both boxes: every crop lies inside the larger box, the setup screen\'s', () => {
    for (const glow of [GLOW_BACK, GLOW_FRONT]) {
      expect(glow.crop.x).toBeGreaterThanOrEqual(-SETUP_REACH.left)
      expect(glow.crop.x + glow.crop.w).toBeLessThanOrEqual(1000 + SETUP_REACH.right)
      expect(glow.crop.y).toBeGreaterThanOrEqual(-SETUP_REACH.up)
      expect(glow.crop.y + glow.crop.h).toBeLessThanOrEqual(SETUP_REACH.down)
    }
  })

  it('names files of revision paths on the CDN: a new drawing is a new path, never a new file at an old one', () => {
    expect(GLOW_BACK.src).toMatch(/\/overhaul\/horizon-flow-v1\/horizon-back\.webp$/)
    expect(GLOW_FRONT.src).toMatch(/\/overhaul\/horizon-flow-v1\/horizon-front\.webp$/)
    expect(GRAIN.src).toMatch(/\/overhaul\/horizon-v1\/horizon-grain\.webp$/)
  })
})
