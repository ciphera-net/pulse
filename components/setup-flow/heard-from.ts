'use client'

// "How did you hear about Pulse?" (Pulse/docs/plans/08-12-2026-how-did-you-hear-plan.md; rulings R166 to R168 and R172
// to R176): who is asked, and the write. The team's owner is asked once, on one screen before the setup's first
// (HeardFrom.tsx); the first answer stands, "Skip" is an answer too, and people invited into a team are never asked.
// The server decides it and says so on /me (`heard_from_asked`: false only for the team's owner while the team has no
// answer and was created after the question shipped); the setup reads it from the /me it already holds.
//
// 🔑 NOT KNOWN IS NOT ASKED. A server without the field (an older backend), a /me still on its way and a /me that failed
// all read as "not known", and the setup goes on without the screen: the question never stands between a person and the
// setup on a guess.
//
// 🔑 THE ANSWER STAYS IN PULSE'S DATABASE (R168): it travels in the one write below and nowhere else, never in a counted
// event. A write the server refuses (409: the team's first answer stands) or that fails never holds the setup up.
import { useCallback } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { ApiError } from '@/lib/api/client'
import { getMe, type MeResponse } from '@/lib/api/me'
import { saveHeardFrom, type HeardFromValue } from '@/lib/api/organization'
import { useAuth } from '@/lib/auth/context'
import { useIsOwner } from '@/lib/auth/permissions'
import { useFeature } from '@/lib/features'
import { useOptionalSiteScope } from '@/lib/scope/SiteScope'
import { reportClientEvent } from '@/lib/utils/clientEvents'
import { logger } from '@/lib/utils/logger'
import { SETUP_FLOW_FLAG } from './flag'
import { ME_CACHE_KEY } from './plan-step'

/** The most the box under Other takes (R173), as the server checks it. */
export const HEARD_FROM_OTHER_MAX = 200

/** Pure: whether /me says this person has been asked for the team, or null when it does not say (an older server). */
export function heardFromAskedOf(me: MeResponse | undefined, orgId: string | null | undefined): boolean | null {
  const asked = me?.teams.find((t) => t.id === orgId)?.heard_from_asked
  return typeof asked === 'boolean' ? asked : null
}

/**
 * Pure: whether the question is due for the person looking. Only with the setup flow's beta on (the screen ships behind
 * it), only for the team's owner, and only when the server says plainly that the team has not been asked: anything not
 * known yet answers no.
 */
export function heardFromDue({ beta, owner, asked }: { beta: boolean | null; owner: boolean; asked: boolean | null }): boolean {
  return beta === true && owner && asked === false
}

/** The words under Other as they are sent: trimmed and at most 200 characters, or nothing. */
export function otherWords(typed: string): string | undefined {
  const words = typed.trim().slice(0, HEARD_FROM_OTHER_MAX)
  return words || undefined
}

export interface HeardFrom {
  /** The question is due now (see heardFromDue). */
  due: boolean
  /**
   * Write the team's answer (or `skipped`), and carry "asked" in the cached /me at once, so nothing in this page asks
   * again. Never waits and never throws: a refusal or a failure is reported and changes nothing for the person.
   */
  record: (answer: HeardFromValue, other?: string) => void
}

export function useHeardFrom(): HeardFrom {
  const { user } = useAuth()
  const isPublic = useOptionalSiteScope()?.mode === 'public'
  // /me as useFeature reads it (the same key and options): no request of its own.
  const { data: me } = useSWR(user && !isPublic ? ME_CACHE_KEY : null, () => getMe(), { revalidateOnFocus: false, dedupingInterval: 300_000 })
  const { mutate } = useSWRConfig()
  const beta = useFeature(SETUP_FLOW_FLAG)
  const owner = useIsOwner()
  const orgId = user?.org_id ?? null
  const due = !isPublic && heardFromDue({ beta, owner, asked: heardFromAskedOf(me, orgId) })

  const record = useCallback(
    (answer: HeardFromValue, other?: string) => {
      if (!orgId) return
      saveHeardFrom(orgId, answer, answer === 'other' ? other : undefined).catch((e: unknown) => {
        reportClientEvent('heard_from_not_saved', e instanceof ApiError ? String(e.status) : 'error')
        logger.warn('Could not record how the team heard about Pulse', e)
      })
      void mutate<MeResponse>(
        ME_CACHE_KEY,
        (cur) => cur && { ...cur, teams: cur.teams.map((t) => (t.id === orgId ? { ...t, heard_from_asked: true } : t)) },
        { revalidate: false },
      )
    },
    [mutate, orgId],
  )

  return { due, record }
}
