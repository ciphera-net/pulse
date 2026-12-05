'use client'

/**
 * `/setup/org`: creating a team. "Create team" in the team menu opens it with `?new=1`. A person whose team has the
 * setup flow's beta gets the new screen in the app's own frame (components/setup-flow/CreateTeam.tsx: R83, R85); every
 * other person gets today's form, unchanged.
 */
import { useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/lib/auth/context'
import { preservePlanParams } from '@/lib/setup/utils'
import { orgCreateError } from '@/lib/api/orgErrors'
import { Button, Input } from '@ciphera-net/facet'
import { PlusIcon } from '@ciphera-net/facet'
import { CreateTeamPage } from '@/components/setup-flow/CreateTeam'
import { SETUP_FLOW_FLAG } from '@/components/setup-flow/flag'
import { useFeature } from '@/lib/features'
import { useCreateTeam } from '@/lib/setup/create-team'

export default function SetupOrgPage() {
  const searchParams = useSearchParams()
  const flowOn = useFeature(SETUP_FLOW_FLAG) === true
  return flowOn && searchParams.get('new') === '1' ? <CreateTeamPage /> : <ClassicSetupOrgPage />
}

function ClassicSetupOrgPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { user } = useAuth()
  const createTeam = useCreateTeam()

  const defaultName = user?.display_name ? `${user.display_name}'s team` : ''
  const [orgName, setOrgName] = useState(defaultName)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!orgName.trim()) return
    setLoading(true)
    setError('')

    try {
      await createTeam(orgName)
      router.push(`/setup/site${preservePlanParams(searchParams)}`)
    } catch (err) {
      // 🔴 The server's own words, not the HTTP status'. ciphera-id rejects a
      // name under three characters and a slug already taken, and both used to
      // render as "Something went wrong, please try again." on a form whose
      // only field is that name. Same fix the site step got on 05-09-2026.
      setError(orgCreateError(err).message)
      setLoading(false)
    }
  }

  return (
    <>
      <div className="text-center mb-8">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-none bg-brand-orange/10 text-brand-ink mb-5">
          <PlusIcon className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Create a team
        </h1>
        <p className="mt-2 text-sm text-neutral-400 max-w-sm mx-auto">
          A team shares its sites, members and billing.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="org-name" className="block text-sm font-medium text-neutral-300 mb-1.5">
            Team name
          </label>
          <Input
            id="org-name"
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
            placeholder="Acme Corp"
            autoFocus
            required
          />
        </div>

        {error && (
          <p className="text-sm text-red-400 text-center">{error}</p>
        )}

        <Button type="submit" className="w-full h-11 md:h-9" disabled={loading}>
          {loading ? 'Creating...' : 'Create team'}
        </Button>
      </form>
    </>
  )
}
