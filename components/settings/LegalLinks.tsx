import { cn } from '@/lib/utils'

// * Ciphera's own policies, under the settings rail. In the Community Edition's build
// * community/components/settings/LegalLinks.tsx replaces this file: Ciphera's policies cover Cloud, not a
// * self-hosted server.
export default function LegalLinks({ className }: { className?: string }) {
  // The authenticated app's one path to the policies (owner pick F1,
  // Tranche A). Quiet by design: nav utility, not content.
  return (
    <div className={cn('text-xs text-muted-foreground', className)}>
      <a
        href="https://ciphera.net/privacy"
        target="_blank"
        rel="noreferrer"
        className="rounded-none transition-colors duration-fast ease-apple hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        Privacy Policy
      </a>
      <span aria-hidden="true" className="mx-2 opacity-50">·</span>
      <a
        href="https://ciphera.net/terms"
        target="_blank"
        rel="noreferrer"
        className="rounded-none transition-colors duration-fast ease-apple hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      >
        Terms of Service
      </a>
    </div>
  )
}
