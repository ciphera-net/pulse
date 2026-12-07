'use client'

/**
 * The page's wait: a narrow bar with a piece travelling along it, and two captions in the page's own type. It is this
 * page's own part, kept to the approved pixel; the classic pages show Facet's KeyDerivationProgress, which reads the
 * same since Facet 0.17.4.
 */
export function Waiting({ label, hint }: { label: string; hint?: string }) {
  return (
    <div role="status" aria-live="polite">
      <div className="relative h-0.5 w-full overflow-hidden bg-white/10">
        <div className="h-full w-2/5 bg-brand-orange" style={{ animation: 'sf-slide 1.3s ease-in-out infinite' }} />
      </div>
      <div className="mt-2 flex justify-between gap-4 text-xs text-neutral-400">
        <span>{label}</span>
        {hint && <span className="shrink-0 text-neutral-500">{hint}</span>}
      </div>
    </div>
  )
}
