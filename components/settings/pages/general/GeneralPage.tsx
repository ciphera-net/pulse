'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSWRConfig } from 'swr'
import { Button, Input, Select, Toggle, toast } from '@ciphera-net/facet'
import { ChartBar, IdentificationCard, Monitor, Warning } from '@phosphor-icons/react'
import { useInstallStatus, useSite } from '@/lib/swr/dashboard'
import { useSitesCache } from '@/lib/swr/sites'
import { getSiteFresh, updateSite, type Site } from '@/lib/api/sites'
import { changeSiteAddress, type SiteAddressChange } from '@/lib/api/site-address'
import { useCan } from '@/lib/auth/permissions'
import { useSettledFeature } from '@/lib/features'
import { usePendingKeys } from '@/lib/hold/pending'
import { timezoneGroupsFor } from '@/lib/utils/timezones'
import { choicesFrom, featuresPayload, type ScriptChoices } from '@/lib/tracking-script'
import { KitPage, KitRow, KitRows, KitSection } from '@/components/settings/kit/Kit'
import { DESTRUCTIVE_OUTLINE } from '@/components/settings/unified/DangerZone'
import SettingsSaveBar from '@/components/settings/SettingsSaveBar'
import { SettingsErrorState } from '@/components/settings/SettingsErrorState'
import SettingsLoadingState from '@/components/settings/SettingsLoadingState'
import DeleteSiteModal from '@/components/sites/DeleteSiteModal'
import ResetDataModal from '@/components/settings/unified/ResetDataModal'
import { SETUP_FLOW_FLAG } from '@/components/setup-flow/flag'
import { useGitHubConnectionRow, useGitHubSettingsBeta } from '@/components/sites/github-edition'
import { AddressRow, EMPTY_ADDRESS, lockOf, refusalOf, useAddressLook, useHeldBeta, type AddressLock } from './AddressRow'
import { ConnectionsSection, useConnectionsSettled, useSiteConnections } from './ConnectionsSection'
import { KeptOutSection } from './KeptOutSection'
import { TrackingScriptSection } from './TrackingScriptSection'

/**
 * Settings → General (settings overhaul P2, PUL-42): the site's name and timezone, its tracking script with one status,
 * what the script counts, the events Pulse kept out, how Sources shows referrers, and reset and delete. It takes in
 * today's Site General, the health half of Monitoring and Bot & Spam's numbers (R2, R3). Drawn with the kit (R5, R6,
 * R8), in the copy deck's words (§3); approved drawing: the mock branch's GeneralMock and DangerDialogsMock.
 *
 * One save for what the page edits (name, timezone, the script's choices, referrers); a platform pick, a reset and a
 * delete act at once, as before. The Do Not Track and Global Privacy Control switches were removed on 05-12-2026: every
 * site leaves out browsers that send Do Not Track and counts those that send Global Privacy Control.
 *
 * With the setup flow's beta the page has a row "Address" between Name and Timezone (./AddressRow.tsx): the address
 * joins the same draft and the same save, through its own route (handleSave says in which order, and why).
 *
 * While the site has a live plugin connection, a section "Connections" follows the script's (./ConnectionsSection.tsx).
 *
 * With the GitHub App connection's beta, Tracking script offers a pull request on GitHub above a code framework's file,
 * and Connections carries the site's pull request in a row of its own (components/sites/github-edition.tsx). The page
 * waits for that beta and for the pull request's read as it waits for the others.
 */

const MAX_NAME = 100

interface Draft {
  name: string
  /** The site's address. Only the Address row changes it, so without the beta it is the saved one throughout. */
  address: string
  timezone: string
  choices: ScriptChoices
  showReferrerDomains: boolean
}

const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b)

const draftOf = (site: Site): Draft => ({
  name: site.name || '',
  address: site.domain,
  timezone: site.timezone || 'UTC',
  choices: choicesFrom(site.script_features),
  showReferrerDomains: site.show_referrer_domains ?? false,
})

function nameProblem(name: string): string | null {
  const n = name.trim()
  if (!n) return 'Give the site a name.'
  if (n.length > MAX_NAME) return `Use ${MAX_NAME} characters or fewer.`
  return null
}

export default function GeneralPage({ siteId }: { siteId: string }) {
  const { data: site, error, isValidating, mutate } = useSite(siteId)
  const canEdit = useCan('sites.edit')
  // The server allows a reset to the owner alone (copy deck §4.7): the row shows only to people who may use it, rather
  // than turning them away after the 6-second hold.
  const canReset = useCan('sites.reset_data')
  const canDelete = useCan('sites.delete')
  // The site's plugin connections are read by the people who may end them: both routes ask for integrations.manage.
  const canManageConnections = useCan('integrations.manage')
  const resetWaiting = usePendingKeys().has(`reset:${siteId}`)

  const { addSite } = useSitesCache()
  const { mutate: mutateKey } = useSWRConfig()

  // The saved state is the baseline; the draft is what is on screen. Both are state, so a save that lands re-renders
  // and the bar's dirty flag clears.
  const [baseline, setBaseline] = useState<Draft | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [nameError, setNameError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<'reset' | 'delete' | null>(null)

  useEffect(() => {
    if (!site || baseline) return
    const d = draftOf(site)
    setBaseline(d)
    setDraft(d)
  }, [site, baseline])

  // The Address row is the setup flow's beta. Until the team's betas are known the page waits in its loading state, so
  // the row never appears under a page already drawn, and the answer is held while the page is open (useHeldBeta).
  const addressRow = useHeldBeta(useSettledFeature(SETUP_FLOW_FLAG), !!site)
  // The Connections section is drawn only while the site has a live connection, so the page waits for the list as it
  // waits for the beta: the section never comes under a page already drawn.
  const connections = useSiteConnections(siteId, canManageConnections)
  // The GitHub App connection's beta, held as the Address row's is: one /me read answers both.
  const githubBeta = useHeldBeta(useGitHubSettingsBeta(), !!site)
  const github = githubBeta === true
  const githubRow = useGitHubConnectionRow(siteId, github && canManageConnections, site?.timezone)
  // The section waits for both reads, the plugins' and GitHub's, within the same wait.
  const connectionsSettled = useConnectionsSettled(githubRow.settled ? connections.list : { status: 'loading' }, !!site)
  // The first visit locks the address. The install status is the read the script section polls while the first visit
  // is awaited (the same key, so no second request), so the row locks while the page is open.
  const { data: install, mutate: rereadInstall } = useInstallStatus(addressRow ? siteId : undefined, { poll: true })
  const firstVisitAt = addressRow ? (install?.first_event_at ?? site?.first_event_at ?? null) : null
  // A lock only the server could tell, held while the page is open: a first visit the page has not read yet, or
  // something connected to the address.
  const [addressLock, setAddressLock] = useState<AddressLock | null>(null)
  const onAddressLock = useCallback(
    (lock: AddressLock) => {
      setAddressLock((held) => held ?? lock)
      // A first visit the page had not seen: read again, so the caption can give its day.
      if (lock.kind === 'locked') void rereadInstall()
    },
    [rereadInstall],
  )
  // Why the address typed was refused at Save, for that text only: the box keeps the line until the text changes.
  const [addressRefused, setAddressRefused] = useState<{ typed: string; line: string } | null>(null)
  const addressOff = firstVisitAt !== null || addressLock !== null
  const typedAddress = (draft?.address ?? '').trim()
  const savedAddress = baseline?.address ?? ''
  const refusedAtSave = addressRefused?.typed === typedAddress ? addressRefused.line : null
  // Nothing is looked at for text the change itself has just answered.
  const look = useAddressLook(siteId, typedAddress, savedAddress, addressRow === true && canEdit && !addressOff && !refusedAtSave, onAddressLock)
  const addressError = refusedAtSave ?? (look?.kind === 'answer' ? refusalOf(look.answer, savedAddress, typedAddress) : null)

  // What a save sends: a box that is off keeps the saved address, whatever was typed into it before it locked.
  const wanted = useMemo(() => (draft && baseline && addressOff ? { ...draft, address: baseline.address } : draft), [draft, baseline, addressOff])

  const tzGroups = useMemo(() => timezoneGroupsFor(draft?.timezone ?? 'UTC'), [draft?.timezone])
  const isDirty = !!(wanted && baseline && !same({ ...wanted, address: wanted.address.trim() }, baseline))

  const set = useCallback(<K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => (d ? { ...d, [key]: value } : d))
  }, [])
  const setChoices = useCallback((change: (c: ScriptChoices) => ScriptChoices) => {
    setDraft((d) => (d ? { ...d, choices: change(d.choices) } : d))
  }, [])

  // Discard puts back everything on the page, the script's switches included (copy deck §4.2: before the overhaul
  // the script block kept its own copy, which Discard never reset).
  const handleDiscard = () => {
    if (!baseline) return
    setDraft(baseline)
    setNameError(null)
    setAddressRefused(null)
  }

  // One save, in up to two requests, because the address has a route of its own (PUT /sites/:id/address):
  //   1. the page's own fields, when one of them changed;
  //   2. the address, when it changed.
  // Fields first: a change of address renames a site that is named after its old address (pulse-backend
  // database.ChangeSiteAddress), so it has to judge the name this save writes; written after it, an unchanged name
  // would put the old address back. What is checked before anything is sent (the name, an empty box, an address
  // already refused) rejects the whole save, as a refused name always has. When the address is refused or fails after
  // the fields were saved, the fields' baseline moves, the address stays in the box with its line, the bar stays on
  // "Unsaved changes" and never says "Saved", and the site is read again.
  const handleSave = useCallback(async () => {
    if (!site || !wanted || !baseline) return
    const problem = nameProblem(wanted.name)
    if (problem) setNameError(problem)
    const address = wanted.address.trim()
    const moving = address !== baseline.address
    const addressProblem = !moving ? null : address ? addressError : EMPTY_ADDRESS
    if (moving && !address) setAddressRefused({ typed: '', line: EMPTY_ADDRESS })
    // Rejected, so the bar keeps the draft and never says "Saved".
    if (problem || addressProblem) throw new Error(problem ?? addressProblem ?? '')

    // 1. Only the fields this page owns: never a whole-object write that would clobber server-owned columns. The
    // script's keys are MERGED over the stored object, so keys this page does not draw survive (storage, ttl, sri).
    const fields: Draft = { ...wanted, name: wanted.name.trim(), address: baseline.address }
    let kept = baseline
    if (!same({ ...wanted, address: baseline.address }, baseline)) {
      try {
        await updateSite(siteId, {
          name: fields.name,
          timezone: fields.timezone,
          script_features: { ...(site.script_features || {}), ...featuresPayload(fields.choices) },
          show_referrer_domains: fields.showReferrerDomains,
        })
      } catch (err) {
        toast.error("Couldn't save. Try again.")
        throw err
      }
      kept = fields
      setBaseline(fields)
      // An address still to be saved stays in its box.
      setDraft((d) => (d ? { ...fields, address: d.address } : d))
    }
    if (!moving) {
      // No toast on success: the bar says Saved (copy deck §3.7).
      await mutate()
      return
    }

    // 2. The address, through its own route. A refusal is an answer, never a thrown error (lib/api/site-address.ts).
    let answer: SiteAddressChange
    try {
      answer = await changeSiteAddress(siteId, address)
    } catch (err) {
      toast.error("Couldn't change the address. Try again.")
      void mutate()
      throw err
    }
    if (answer.change !== 'ok') {
      const lock = lockOf(answer)
      const line = refusalOf(answer, baseline.address, address)
      if (lock) onAddressLock(lock)
      if (line) setAddressRefused({ typed: address, line })
      void mutate()
      throw new Error(answer.change)
    }

    // Made. The site as the server has it now, past the client's two-second cache: renamed with the address when it
    // was named after the old one, its platform cleared.
    setAddressRefused(null)
    let fresh: Site | null = null
    try {
      fresh = await getSiteFresh(siteId)
    } catch {
      toast.error('The address is changed. Reload the page to see it everywhere.')
    }
    const next = fresh ? draftOf(fresh) : { ...kept, address: answer.host }
    setBaseline(next)
    setDraft(next)
    if (fresh) {
      // The site menu and the header read the list.
      void addSite(fresh)
      await mutate(fresh, { revalidate: false })
    } else {
      void mutate()
    }
    // What was read for the old address: the install status, and the install check the server cleared.
    void rereadInstall()
    void mutateKey(['install-check', siteId])
  }, [site, wanted, baseline, addressError, siteId, mutate, onAddressLock, addSite, rereadInstall, mutateKey])

  if (error && !site) {
    return <SettingsErrorState title="Couldn't load this site" message="" onRetry={() => mutate()} retrying={isValidating} />
  }
  if (!site || !draft || !baseline || addressRow === null || githubBeta === null || !connectionsSettled) return <SettingsLoadingState rows={3} />

  const c = draft.choices
  const toggle = (on: boolean, flip: () => void, label: string) => (
    <Toggle checked={on} onChange={flip} disabled={!canEdit} aria-label={label} />
  )
  const feature = (k: keyof ScriptChoices['features']) => () => setChoices((x) => ({ ...x, features: { ...x.features, [k]: !x.features[k] } }))
  const kind = (k: keyof ScriptChoices['kinds']) => () => setChoices((x) => ({ ...x, kinds: { ...x.kinds, [k]: !x.kinds[k] } }))
  const timezoneChanged = draft.timezone !== baseline.timezone

  return (
    <KitPage>
      <KitSection title="Name and timezone" icon={<IdentificationCard />}>
        <KitRows>
          <KitRow label="Name" caption="Shown in Pulse and in your reports." htmlFor="site-name">
            <Input
              id="site-name"
              value={draft.name}
              onChange={(e) => {
                set('name', e.target.value)
                if (nameError) setNameError(null)
              }}
              placeholder="My website"
              disabled={!canEdit}
              error={nameError ?? undefined}
            />
          </KitRow>
          {addressRow && (
            <AddressRow
              saved={baseline.address}
              typed={draft.address}
              onType={(v) => set('address', v)}
              canEdit={canEdit}
              firstVisitAt={firstVisitAt}
              timezone={site.timezone}
              lock={addressLock}
              look={look}
              error={addressError}
            />
          )}
          <KitRow
            label="Timezone"
            caption={
              timezoneChanged
                ? 'Your days in Pulse start at midnight in this timezone. Past days are regrouped into the new timezone.'
                : 'Your days in Pulse start at midnight in this timezone.'
            }
            htmlFor="site-timezone"
          >
            <Select
              id="site-timezone"
              value={draft.timezone}
              onChange={(v) => set('timezone', v)}
              groups={tzGroups}
              placeholder="Pick a timezone"
              disabled={!canEdit}
              className="w-full"
              aria-label="Timezone"
            />
          </KitRow>
        </KitRows>
      </KitSection>

      <TrackingScriptSection
        siteId={siteId}
        domain={site.domain}
        siteKey={site.site_key}
        framework={site.detected_framework}
        onFrameworkSaved={() => void mutate()}
        // The same beta as the Address row (held above): a code framework's file, patch and command (step 8).
        fileSteps={addressRow === true}
        github={github}
      />

      <ConnectionsSection siteId={siteId} timezone={site.timezone} read={connections} github={githubRow} />

      <KitSection
        title="What the script counts"
        description="Changes apply to your site within a few minutes of saving. Your script stays the same."
        icon={<ChartBar />}
      >
        <KitRows>
          <KitRow label="Scroll depth" caption="How far down each page people scroll." control={toggle(c.features.scroll, feature('scroll'), 'Scroll depth')} />
          <KitRow label="Outbound links" caption="Clicks on links to other sites." control={toggle(c.features.outbound, feature('outbound'), 'Outbound links')} />
          <KitRow label="File downloads" caption="Clicks that download a file, like a PDF or ZIP." control={toggle(c.features.downloads, feature('downloads'), 'File downloads')} />
          <KitRow
            label="Clicks, copies and forms"
            caption="Visitors download about 1 KB more while this is on."
            control={toggle(c.interactions, () => setChoices((x) => ({ ...x, interactions: !x.interactions })), 'Clicks, copies and forms')}
          />
          {c.interactions && (
            <>
              <KitRow
                label="Clicks"
                caption="The words on the buttons and links people click. Emails and numbers are removed in the browser, and words are cut at 60 characters."
                control={toggle(c.kinds.clicks, kind('clicks'), 'Clicks')}
              />
              <KitRow
                label="Copies"
                caption="How much text people copy, and from what kind of element. Never the text itself."
                control={toggle(c.kinds.copy, kind('copy'), 'Copies')}
              />
              <KitRow
                label="Forms sent"
                caption="That a form was sent, its name and how many fields it has. Never what was typed."
                control={toggle(c.kinds.forms, kind('forms'), 'Forms sent')}
              />
            </>
          )}
        </KitRows>
      </KitSection>

      <KeptOutSection siteId={siteId} />

      <KitSection title="Dashboard display" description="Changes how the dashboard shows data, not what Pulse collects." icon={<Monitor />}>
        <KitRows>
          <KitRow
            label="Show referrers as web addresses"
            caption="In Sources, show google.com instead of Google. Direct visits and shared links keep their names."
            control={toggle(draft.showReferrerDomains, () => set('showReferrerDomains', !draft.showReferrerDomains), 'Show referrers as web addresses')}
          />
        </KitRows>
      </KitSection>

      {(canReset || canDelete) && (
        <KitSection title="Danger zone" description="You have 6 seconds to undo each of these." tone="danger" icon={<Warning />}>
          <KitRows>
            {canReset && (
              <KitRow
                label="Reset data"
                caption="Delete some or all of this site's stats."
                control={
                  // A reset waiting behind the Undo bar keeps this off: a second confirm would send the first at once,
                  // past its Undo.
                  <Button variant="outline" size="sm" className={DESTRUCTIVE_OUTLINE} disabled={resetWaiting} onClick={() => setDialog('reset')}>
                    Reset data
                  </Button>
                }
              />
            )}
            {canDelete && (
              <KitRow
                label="Delete site"
                caption="Stop counting and remove the site. You can restore it for 7 days."
                control={
                  <Button variant="outline" size="sm" className={DESTRUCTIVE_OUTLINE} onClick={() => setDialog('delete')}>
                    Delete site
                  </Button>
                }
              />
            )}
          </KitRows>
        </KitSection>
      )}

      <ResetDataModal open={dialog === 'reset'} onClose={() => setDialog(null)} onReset={() => mutate()} siteDomain={site.domain} siteId={siteId} />
      <DeleteSiteModal open={dialog === 'delete'} onClose={() => setDialog(null)} siteName={site.name || ''} siteDomain={site.domain} siteId={siteId} />

      {canEdit && <SettingsSaveBar isDirty={isDirty} onSave={handleSave} onDiscard={handleDiscard} />}
    </KitPage>
  )
}
