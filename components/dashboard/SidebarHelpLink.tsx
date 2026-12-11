'use client'

import { Lifebuoy } from '@phosphor-icons/react'

/**
 * Help & Support at the sidebar's foot: the lifebuoy and the words, or the lifebuoy alone on the collapsed rail,
 * opening `href` in a new tab so the dashboard the person is asking about stays as it is. Cloud's foot opens Ciphera's
 * contact page through it (components/support/HelpSupportButton.tsx); the Community Edition's opens the Support section
 * of the self-hosting docs (community/components/dashboard/SidebarFoot.tsx), so the two cannot drift apart.
 */
export function SidebarHelpLink({ href, collapsed }: { href: string; collapsed?: boolean }) {
  if (collapsed) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="w-9 h-9 flex items-center justify-center rounded-none text-neutral-500 hover:text-neutral-300 hover:bg-white/[0.06] transition-colors ease-apple"
        aria-label="Help &amp; Support"
      >
        <Lifebuoy className="w-[18px] h-[18px]" />
      </a>
    )
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2.5 rounded-none px-2.5 py-2 text-sm font-medium text-neutral-400 hover:text-white hover:bg-white/[0.06] transition-all duration-fast ease-apple w-full overflow-hidden"
    >
      <span className="w-7 h-7 flex items-center justify-center shrink-0">
        <Lifebuoy className="w-[18px] h-[18px]" />
      </span>
      <span className="whitespace-nowrap overflow-hidden">Help &amp; Support</span>
    </a>
  )
}
