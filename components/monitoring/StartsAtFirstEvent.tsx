'use client'

import type { ReactNode } from 'react'
import { useCan } from '@/lib/auth/permissions'
import { addScriptHref } from '@/components/setup-flow/add-script'
import { ADD_THE_SCRIPT } from '@/components/setup-flow/first-visit'
import type { Note } from '@/components/ui/SkeletonNote'

/**
 * The one way the "turns on by itself" states bring a site's first event closer: installing the script. Only people
 * who can edit the site get it, as on the install banner. The Uptime and Performance pages and their dashboard widgets
 * (option A, picked 03-12-2026) all take it from here, so the label, the page and the site it opens on are one. It opens
 * the site's dashboard, which is the setup until the first visit (R156).
 */
export function useInstallScriptAction(siteId: string): { label: string; href: string } | undefined {
  const canEdit = useCan('sites.edit')
  if (!canEdit) return undefined
  return { label: 'Install the script', href: addScriptHref(siteId) }
}

/**
 * The Uptime and Performance pages before the site's first event, in a team with the beta monitoring-on-by-default
 * (option B, picked 02-12-2026): the page's own skeleton (`skeleton`) with one note (look E1,
 * components/ui/SkeletonNote), saying the feature turns on by itself when the first event arrives, and one way to bring
 * that event closer: "Add the script", as every such pointer is (R156).
 */
export function StartsAtFirstEvent({ siteId, icon, title, line, skeleton }: { siteId: string; icon: ReactNode; title: string; line: string; skeleton: (note: Note) => ReactNode }) {
  const action = useInstallScriptAction(siteId)
  return skeleton({ icon, title, description: line, action: action && { ...action, label: ADD_THE_SCRIPT } })
}
