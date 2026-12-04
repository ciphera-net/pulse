'use client'

import { MailIcon } from '@ciphera-net/facet'
import { developerEmailHref } from '@/lib/setup/developer-email'

/**
 * "Email to developer", beside Copy in the install step's code block (options round 29-11-2026, option A). A link, not
 * a button: it opens the person's own email app with the message written (lib/setup/developer-email.ts). It wears the
 * Copy control's own classes, so the two read as a pair: copy the script yourself, or send it on.
 */
export function EmailToDeveloper({ domain, siteKey }: { domain: string; siteKey?: string | null }) {
  return (
    <a
      href={developerEmailHref(domain, siteKey)}
      className="flex items-center gap-1.5 shrink-0 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer ease-apple"
    >
      <MailIcon className="w-3.5 h-3.5" />
      Email to developer
    </a>
  )
}
