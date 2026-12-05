'use client'

/**
 * `/sites/new`: adding a site. A team with the setup flow's beta (R3) gets the new page, where Pulse looks at the
 * address before anything is added (components/setup-flow/AddSite.tsx: part 5, R56, R61, R65, R78); every other team
 * gets today's page, unchanged (./classic.tsx).
 *
 * While the team's betas are not known yet, today's page: it works for every team, so a team whose betas never
 * answer is never left without a way to add a site. A beta team that opens this address directly sees the new page
 * once the betas answer, which the app has usually asked for before this page loads.
 */
import { AddSitePage } from '@/components/setup-flow/AddSite'
import { SETUP_FLOW_FLAG } from '@/components/setup-flow/flag'
import { useFeature } from '@/lib/features'
import ClassicNewSitePage from './classic'

export default function NewSitePage() {
  return useFeature(SETUP_FLOW_FLAG) === true ? <AddSitePage /> : <ClassicNewSitePage />
}
