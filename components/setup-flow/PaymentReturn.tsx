'use client'

// The payment's return (R132, R139; the round "Plan, done, invitations", option D1 "The sheet", board version 5): the
// same sheet as the plan step. "Confirming your payment" with the sign-up page's moving bar, then the plan named in a
// pane and one next step. A payment that failed, one not confirmed in time and a check that could not run are the
// same sheet with a dot and words above the title, the plan kept for "Try again" (finding 2). It shows wherever the
// person lands, with a site or without one (finding 3), and a member who is not the owner is never told the owner has
// a step left (finding 9). The lab's drawing: Pulse/docs/data/02-12-2026-onboarding-flow-lab/lab/pdi.tsx (PageD1).
import type { ReactNode } from 'react'
import Link from 'next/link'
import { Button } from '@ciphera-net/facet'
import { CalendarBlank, ChartLineUp, CurrencyEur, Package } from '@phosphor-icons/react'
import { formatEuroCents } from '@/lib/utils/money'
import { periodWords, type NextStep } from './plan'
import { Facts, QUIET, SHEET_PANE, SheetHead, SheetPage, StatusWords, WaitBar, type Tone } from './sheet'

export type PaymentView = 'confirming' | 'confirmed' | 'failed' | 'unconfirmed' | 'error'

/** The plan the payment is for, as far as it is known. */
export interface PaidPlan {
  /** "Business". */
  name: string
  limit: number
  interval: string
  /** One period's list price with VAT, in cents; null when the price list does not hold it. */
  priceCents: number | null
  /** "7 December 2027", once the payment is confirmed and the server names the day; null otherwise. */
  nextPayment: string | null
}

const BILLING = '/settings/organization/billing'
const PRIMARY = 'h-12 w-full rounded-none text-[15px] font-semibold'

// The words of the round (R139: D1 as drawn); the failed payment's are R108's.
const WORDS: Record<Exclude<PaymentView, 'confirmed'>, { tone: Tone; status: string; title: string; line: string }> = {
  confirming: {
    tone: 'busy',
    status: 'Confirming your payment',
    title: 'Almost there',
    line: 'Cards confirm in seconds, and a bank can take a minute. Your plan starts the moment the payment lands.',
  },
  failed: {
    tone: 'bad',
    status: 'Payment not taken',
    title: "Your payment didn't go through",
    line: "The payment was declined or cancelled, so your plan wasn't activated. Nothing has been charged. You can try again with the same or another payment method.",
  },
  unconfirmed: {
    tone: 'warn',
    status: 'Pulse is still waiting for an answer',
    title: "We couldn't confirm your payment",
    line: "If you cancelled or the payment failed, nothing was charged and you can try again. If you completed it, your plan starts by itself within a few minutes, and you won't be charged twice.",
  },
  error: {
    tone: 'warn',
    status: "Pulse can't check right now",
    title: "We can't check your payment right now",
    line: "The problem is on our side. If you completed the payment, your plan starts by itself, and you won't be charged twice.",
  },
}

/** The plan in a pane: the plan, its events, its price, and once confirmed the next payment. */
function PlanPane({ plan }: { plan: PaidPlan }) {
  const rows = [
    { name: 'Plan', mark: <Package />, value: plan.name, data: 'plan' },
    { name: 'Events', mark: <ChartLineUp />, value: `${plan.limit.toLocaleString('en-GB')} a month`, data: 'events' },
  ]
  if (plan.priceCents !== null) {
    rows.push({ name: 'Price', mark: <CurrencyEur />, value: `${formatEuroCents(plan.priceCents)} ${periodWords(plan.interval)}, VAT included`, data: 'price' })
  }
  if (plan.nextPayment) rows.push({ name: 'Next payment', mark: <CalendarBlank />, value: plan.nextPayment, data: 'next-payment' })
  return (
    <div className={`px-4 py-4 ${SHEET_PANE}`} data-paid-plan="">
      <Facts rows={rows} />
    </div>
  )
}

function ViewBilling() {
  return (
    <p className="mt-4 text-center">
      <Link href={BILLING} className={QUIET} data-view-billing="">
        View billing
      </Link>
    </p>
  )
}

const NEXT_WORDS: Record<NextStep['kind'], string> = {
  'add-site': 'Add your site',
  setup: 'Back to the setup',
  dashboard: 'Open the dashboard',
}

/** What the sheet shows: a member's arrival, a confirmed payment (its plan is the subscription's), or the wait and
 *  its endings (the plan only when the return address named it). */
export type PaymentReturnView =
  | { kind: 'member' }
  | { kind: 'confirmed'; plan: PaidPlan; next: NextStep }
  | { kind: Exclude<PaymentView, 'confirmed'>; plan: PaidPlan | null }

/**
 * The sheet itself. `team` is the team's name, null when it could not be read. `dashboard` is the dashboard waiting
 * under the sheet when the next step opens it (R145: it rises from there on "Open the dashboard").
 */
export function PaymentReturnSheet({
  view,
  team,
  onTryAgain,
  onCheckAgain,
  onNext,
  dashboard,
}: {
  view: PaymentReturnView
  team: string | null
  onTryAgain: () => void
  onCheckAgain: () => void
  onNext: () => void
  dashboard?: ReactNode
}) {
  return (
    <SheetPage width={512} data="payment" dashboard={dashboard}>
      <div aria-live="polite" data-payment-view={view.kind}>
        <Body view={view} team={team} onTryAgain={onTryAgain} onCheckAgain={onCheckAgain} onNext={onNext} />
      </div>
    </SheetPage>
  )
}

function Body({ view, team, onTryAgain, onCheckAgain, onNext }: Omit<Parameters<typeof PaymentReturnSheet>[0], 'dashboard'>) {
  if (view.kind === 'member') {
    return (
      <>
        <SheetHead title={team ? `You're in ${team}` : "You're in"} line="Your account is ready. The team's sites are on the dashboard." />
        <Button onClick={onNext} className={`mt-7 ${PRIMARY}`} data-payment-next="member">
          Open the dashboard
        </Button>
      </>
    )
  }
  if (view.kind === 'confirmed') {
    const { plan, next } = view
    const line =
      next.kind === 'add-site'
        ? 'Your plan is active. Add your site next, so Pulse can start counting.'
        : plan.nextPayment
          ? `Your plan is active. The next payment is on ${plan.nextPayment}.`
          : 'Your plan is active.'
    return (
      <>
        <SheetHead
          eyebrow={<StatusWords tone="good" words="Payment confirmed" />}
          title={team ? `${team} is on ${plan.name}` : `Your team is on ${plan.name}`}
          line={line}
        />
        <div className="mt-7">
          <PlanPane plan={plan} />
        </div>
        <Button onClick={onNext} className={`mt-6 ${PRIMARY}`} data-payment-next={next.kind}>
          {NEXT_WORDS[next.kind]}
        </Button>
        <ViewBilling />
      </>
    )
  }
  const w = WORDS[view.kind]
  return (
    <>
      <SheetHead eyebrow={<StatusWords tone={w.tone} words={w.status} />} title={w.title} line={w.line} />
      {view.kind === 'confirming' && (
        <div className="mt-7">
          <WaitBar />
        </div>
      )}
      {view.plan && (
        <div className="mt-7">
          <PlanPane plan={view.plan} />
        </div>
      )}
      {view.kind === 'confirming' ? (
        <p className="mt-6 text-center text-xs text-neutral-500" data-payment-hint="">
          If this takes more than a few minutes, look in{' '}
          <Link href={BILLING} className="text-neutral-300 underline-offset-4 hover:text-white hover:underline">
            Billing
          </Link>
          . You won&apos;t be charged twice.
        </p>
      ) : (
        <>
          <Button
            onClick={view.kind === 'error' ? onCheckAgain : onTryAgain}
            className={`mt-6 ${PRIMARY}`}
            data-payment-next={view.kind === 'error' ? 'check' : 'retry'}
          >
            {view.kind === 'error' ? 'Check again' : 'Try again'}
          </Button>
          <ViewBilling />
        </>
      )}
    </>
  )
}
