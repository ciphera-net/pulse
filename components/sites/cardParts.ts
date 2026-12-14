'use client'

// The site card's parts (moved out of the old FleetCard on 24-11-2026; that card left on 30-11-2026, when the new one
// reached every team): a card asks for its picture only near the viewport, a card with no picture takes its favicon's
// colour, and the settings link that names the site first. (The light test of the picture under the band left on
// 10-12-2026, when the band became solid: R54.)
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react'
import { FAVICON_SERVICE_URL } from '@/lib/utils/favicon'

/** Lazy-fetch gate: captures are 150–400KB each, so a card only requests its
 * preview once it approaches the viewport. */
export function useInView<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true)
          observer.disconnect()
        }
      },
      { rootMargin: '200px' }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, inView]
}

/**
 * Dominant favicon color (as an "r g b" triplet) for the no-capture fallback
 * plate. Purely cosmetic: any failure (no favicon, canvas quirk) resolves to
 * null and the plate stays neutral — never a user-visible error.
 */
export function useFaviconTint(domain: string, enabled: boolean): string | null {
  const [tint, setTint] = useState<string | null>(null)
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') return
    let cancelled = false
    const img = document.createElement('img')
    img.onload = () => {
      if (cancelled) return
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 16
        canvas.height = 16
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0, 16, 16)
        const data = ctx.getImageData(0, 0, 16, 16).data
        let r = 0
        let g = 0
        let b = 0
        let n = 0
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 32) continue
          r += data[i]
          g += data[i + 1]
          b += data[i + 2]
          n++
        }
        if (n > 0) setTint(`${Math.round(r / n)} ${Math.round(g / n)} ${Math.round(b / n)}`)
      } catch {
        /* cosmetic only */
      }
    }
    img.src = `${FAVICON_SERVICE_URL}?domain=${encodeURIComponent(domain)}&sz=64`
    return () => {
      cancelled = true
    }
  }, [domain, enabled])
  return tint
}

export function activeSiteHref(siteId: string) {
  return {
    href: '/settings/site/general',
    onClick: (e: MouseEvent) => {
      e.stopPropagation()
      sessionStorage.setItem('pulse_active_site', siteId)
    },
  }
}
