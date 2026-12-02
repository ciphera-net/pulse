import { buttonVariants } from '@ciphera-net/facet'
import { cn } from '@/lib/utils'
import { SIGNUP_HREF } from '@/components/public/links'

/**
 * What the demo adds to the product's chrome (PUL-34, D6): a way out of the demo into the product. A customer's link
 * has none (the 02-09-2026 ruling removed the Powered-by badge from share links). The demo's top bar also carried a
 * muted "Live demo" label until 02-12-2026; it was removed, so the demo's bars look as the product's do, and the
 * page's title still names it.
 */

/**
 * The demo's one action. `target="_top"` so that inside the marketing page's frame it opens
 * the whole window rather than a sign-up form inside the device.
 */
export function TryPulseFreeButton({ className }: { className?: string }) {
  return (
    <a href={SIGNUP_HREF} target="_top" className={cn(buttonVariants({ size: 'sm' }), 'shrink-0 ease-apple', className)}>
      Try Pulse free
    </a>
  )
}
