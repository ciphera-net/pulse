'use client'

/**
 * The brand in the header, the dashboard's live dot and the sign-in line, from the Pulse sign-up page (id-frontend
 * components/pulse-signup/brand.tsx). The Ciphera ID and Terms lines are Cloud's and stay out.
 */

import Link from 'next/link'
import { PulseWordmark } from '@/components/PulseWordmark'
import { cdnUrl } from '@/lib/cdn'

/** The icon and "Pulse", with the edition's name under it (components/PulseWordmark.tsx). */
export function PulseBrand({ iconClass = 'h-8', textClass = 'text-lg' }: { iconClass?: string; textClass?: string }) {
  return (
    <span className="flex w-fit items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={cdnUrl('/pulse_icon_no_margins.png')} alt="" className={`${iconClass} w-auto`} />
      <PulseWordmark className={`${textClass} font-bold tracking-tight text-white`} />
    </span>
  )
}

/** The dashboard's own live dot: orange, with a slow ring going out from it. */
export function LiveDot() {
  return (
    <span className="relative flex h-2 w-2 shrink-0">
      <span
        className="absolute inline-flex h-full w-full rounded-full bg-brand-orange"
        style={{ animation: 'sf-ping 1.8s cubic-bezier(0, 0, 0.2, 1) infinite' }}
      />
      <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-orange" />
    </span>
  )
}

export function SignInLine({ href, className = '' }: { href: string; className?: string }) {
  return (
    <p className={`text-sm ${className}`}>
      <span className="text-neutral-400">Already have an account? </span>
      <Link href={href} className="font-medium text-white hover:underline">
        Sign in
      </Link>
    </p>
  )
}
