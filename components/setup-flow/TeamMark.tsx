'use client'

import { UsersThree } from '@phosphor-icons/react'

/**
 * A team as the team menu draws one: a square with its first letter, or a people mark while it has no name. Used by
 * "Create a team" (CreateTeam.tsx, beside the name as it is typed) and by the new team's "Add a site" (AddSite.tsx,
 * the "is ready" line).
 */
export function TeamMark({ name, size = 'h-9 w-9 text-sm' }: { name: string; size?: string }) {
  const letter = name.trim().charAt(0).toUpperCase()
  return (
    <span
      className={`flex shrink-0 items-center justify-center border border-white/[0.08] bg-white/[0.06] font-semibold text-white ${size}`}
      aria-hidden
      data-team-mark=""
    >
      {letter || <UsersThree className="h-4 w-4 text-neutral-500" />}
    </span>
  )
}
