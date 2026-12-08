'use client'

// Creating a team, for a person whose team has the setup flow's beta (R66 group c; the approved drawing: R83 option 1
// "Its own screen", its words R85). Drawn as part 5's add-site screen is, in the app's own frame: on the left the
// team's name and what the team starts with, on the right its first site waiting; "Create team" then opens the new
// team's own "Add a site" (/setup/site, AddSitePage with the "is ready" line). Two screens, one look.
//
// What the team starts with is what the server does: its creator as owner, the free plan, and the beta switch of the
// team the person is in (R68, pulse-backend CreateOrganizationHandler copies it while this beta is on for that team).
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Flask, Package, UserCircle } from '@phosphor-icons/react'
import { Button, InputGroup, InputGroupAddon, InputGroupInput } from '@ciphera-net/facet'
import { SkeletonLine } from '@/components/skeleton/primitives'
import { orgCreateError } from '@/lib/api/orgErrors'
import { useAuth } from '@/lib/auth/context'
import { FREE_EVENT_LIMIT, FREE_SITE_LIMIT, formatSiteCount } from '@/lib/plans'
import { hasFeature } from '@/lib/edition'
import { useCreateTeam } from '@/lib/setup/create-team'
import { useOrganization } from '@/lib/swr/organizations'
import { BLOCK, FACT_MARK, FIELD } from './AddSite'
import { TeamMark } from './TeamMark'

const FIELD_ID = 'team-name'
/** The server's own floor for a name is two characters, but a name under three makes a slug the server refuses. */
const NAME_MIN = 3
const NAME_MAX = 50

/** "<first name>'s team" for an account with a name (R85, as today's form fills it), else empty. */
export function defaultTeamName(displayName: string | null | undefined): string {
  const first = (displayName ?? '').trim().split(/\s+/)[0] ?? ''
  return first ? `${first}'s team` : ''
}

/** What the new team starts with. The beta line follows the team the person is in (R68). */
function TeamFacts() {
  const { organization } = useOrganization()
  return (
    <dl className="mt-5 grid grid-cols-[auto,1fr] items-center gap-x-6 gap-y-2.5 text-sm" data-team-facts="">
      <dt className="text-neutral-500">Owner</dt>
      <dd className="flex min-w-0 items-center gap-2 text-white" data-team-fact="owner">
        <span className={FACT_MARK}>
          <UserCircle className="text-neutral-400" />
        </span>
        You
      </dd>
      {hasFeature('billing') && (
        <>
          <dt className="text-neutral-500">Plan</dt>
          <dd className="flex min-w-0 items-center gap-2 text-white" data-team-fact="plan">
            <span className={FACT_MARK}>
              <Package className="text-neutral-400" />
            </span>
            Free: {formatSiteCount(FREE_SITE_LIMIT)}, {FREE_EVENT_LIMIT.toLocaleString('en-US')} events a month
          </dd>
        </>
      )}
      <dt className="text-neutral-500">Beta features</dt>
      <dd className="flex min-w-0 items-center gap-2 text-white" data-team-fact="beta">
        <span className={FACT_MARK}>
          <Flask className="text-neutral-400" />
        </span>
        {organization ? (
          <span className="truncate">
            {organization.beta_features_enabled ? 'On' : 'Off'}, as in {organization.name}
          </span>
        ) : (
          <SkeletonLine className="h-3 w-28" />
        )}
      </dd>
    </dl>
  )
}

export function CreateTeamPage() {
  const router = useRouter()
  const { user } = useAuth()
  const createTeam = useCreateTeam({ slugs: 'robust' })
  const [name, setName] = useState(() => defaultTeamName(user?.display_name))
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = name.trim().length >= NAME_MIN

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!ready || creating) return
    setCreating(true)
    setError(null)
    createTeam(name)
      .then(() => router.push('/setup/site?ready=1'))
      .catch((err: unknown) => {
        setError(orgCreateError(err).message)
        setCreating(false)
      })
  }

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 py-8 sm:px-6" data-create-team="">
      <h1 className="text-2xl font-semibold tracking-tight text-white">Create a team</h1>
      <p className="mt-1 text-sm text-neutral-400">A team has its own sites, members and plan. You can rename it later.</p>
      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <form onSubmit={submit} className={BLOCK} data-team-left="">
          <label htmlFor={FIELD_ID} className="mb-2 block text-sm font-medium text-white">
            Team name
          </label>
          <InputGroup className={`h-14 ${FIELD}`}>
            <InputGroupAddon align="inline-start" className="pl-2.5">
              <TeamMark name={name} />
            </InputGroupAddon>
            <InputGroupInput
              id={FIELD_ID}
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              placeholder="Acme"
              maxLength={NAME_MAX}
              className="h-full text-lg md:text-lg"
            />
          </InputGroup>
          <TeamFacts />
          {error && (
            <p role="alert" className="mt-6 text-sm text-red-400" data-team-error="">
              {error}
            </p>
          )}
          <div className="mt-auto flex items-center justify-between gap-4 pt-8" data-team-foot="">
            <p className="text-xs text-neutral-500">Its first site comes next.</p>
            <Button
              type="submit"
              disabled={!ready || creating}
              isLoading={creating}
              className="h-10 shrink-0 rounded-none px-5 text-sm font-semibold"
              data-team-button=""
            >
              {creating ? 'Creating' : 'Create team'}
            </Button>
          </div>
        </form>
        <section className={BLOCK} data-team-next="">
          <div
            className="relative flex items-center justify-center overflow-hidden border border-white/[0.08] bg-white/[0.02]"
            style={{ aspectRatio: '1280 / 720' }}
          >
            <p className="px-8 text-center text-sm text-neutral-500">The team&apos;s first site shows here next.</p>
          </div>
        </section>
      </div>
    </div>
  )
}
