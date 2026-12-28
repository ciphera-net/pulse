'use client'

import { useEffect, useState } from 'react'
import { Button, toast } from '@ciphera-net/facet'
import { ClockCounterClockwise } from '@phosphor-icons/react'
import { useCan } from '@/lib/auth/permissions'
import { useSite } from '@/lib/swr/dashboard'
import { ServicesSection, useServiceReads } from './edition'
import { useImportSources } from '@/lib/import/useImportSources'
import { ga4CallbackMessage, type ImportMessage } from '@/lib/import/messages'
import type { SourceId } from '@/lib/import/source-display'
import { useImportSlot } from '@/components/settings/import/useImportSlot'
import { useImportWaitsForFirstVisit } from '@/components/setup-flow/import-gate'
import SettingsLoadingState from '@/components/settings/SettingsLoadingState'
import { KitPage, KitRow, KitRows, KitSection } from '@/components/settings/kit/Kit'
import { ImportHistory, SECTION_LINE_EMPTY } from './ImportHistory'
import { ExportSection } from './ExportSection'
import { GSC_CALLBACK } from './words'

// ─── Settings → Data (settings overhaul P6; copy deck §8; rulings R23, R24, R31, R32) ─────────────────────────────
//
// Connected services · Import history · Export, each gated on its own (copy deck §8.6 finding 7): the services need
// integrations.manage, the export analytics.export, and the import nothing, so every member reads an import's status.
// The import section exists only where the server lists a source this build can drive (useImportSources). The services
// come from the edition seam (./edition.tsx): the Community Edition has none, so its page starts at the import.

/**
 * The way back from Google lands here with a code in the address, once /sites/:id/settings has finished the connection:
 * `?gsc=` (Search Console) and `?ga4=` (the Google Analytics import's popup). Each is said once, then scrubbed from the address so a reload does
 * not say it again.
 */
function useCallbackCodes(): ImportMessage | null {
  const [ga4Notice, setGa4Notice] = useState<ImportMessage | null>(null)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const gsc = params.get('gsc')
    const ga4 = params.get('ga4')
    if (gsc === null && ga4 === null) return
    if (gsc !== null) {
      // A code without words of its own is a connection that was not made, and says so.
      const msg = Object.hasOwn(GSC_CALLBACK, gsc) ? GSC_CALLBACK[gsc] : GSC_CALLBACK.error
      if (msg.type === 'success') toast.success(msg.text)
      else toast.error(msg.text)
      params.delete('gsc')
    }
    if (ga4 !== null) {
      // Said in the Google Analytics row of the popup's own page; the opener learns the outcome by reading again.
      setGa4Notice(ga4CallbackMessage(ga4))
      params.delete('ga4')
    }
    const rest = params.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`)
  }, [])
  return ga4Notice
}

export default function DataPage({ siteId }: { siteId: string }) {
  const canManage = useCan('integrations.manage')
  const canExport = useCan('analytics.export')
  // Who gets "Add the script" before the first visit: people who can edit the site, the check the add-the-script
  // pointers hide on (the install banner, useInstallScriptAction, the sites card).
  const canEditSite = useCan('sites.edit')
  const { data: site, error: siteError, mutate: mutateSite } = useSite(siteId)
  const [retryingSite, setRetryingSite] = useState(false)
  // A member's page has no services, so their status is never asked for.
  const services = useServiceReads(canManage ? siteId : '')

  const sourcesState = useImportSources(siteId)
  const sources = sourcesState.status === 'available' ? sourcesState.sources : []
  // The slot is read through the upload window, which answers for an upload source.
  const discovery = sources.find((s) => s.flow === 'upload')?.id ?? null
  const [localUpload, setLocalUpload] = useState<SourceId | null>(null)
  const slot = useImportSlot(siteId, discovery, { localUpload: localUpload !== null })
  // Before the site's first visit a new import waits for it (R185, R186). The setup module decides, from its beta and
  // the site's install status; this page asks no flag itself (no-beta.test.ts). `null` while either is on its way.
  const importWaits = useImportWaitsForFirstVisit(siteId, site, !!siteError)

  const ga4Notice = useCallbackCodes()

  const loading =
    (canManage && services?.isLoading) ||
    sourcesState.status === 'loading' ||
    (sourcesState.status === 'available' && slot.status === 'loading') ||
    // The import section claims nothing (sources, or the line about the first visit) until that answer is in.
    (sourcesState.status === 'available' && slot.status === 'ready' && importWaits === null) ||
    (canExport && !site && !siteError)
  if (loading) return <SettingsLoadingState rows={6} />

  const retrySite = () => {
    setRetryingSite(true)
    Promise.resolve(mutateSite()).finally(() => setRetryingSite(false))
  }

  let importSection: React.ReactNode = null
  if (sourcesState.status === 'error') {
    importSection = (
      <ImportProblem
        title="Couldn't load the import tools"
        line="Nothing about your data has changed."
        onRetry={sourcesState.retry}
      />
    )
  } else if (sourcesState.status === 'available' && slot.status === 'error') {
    importSection = (
      <ImportProblem
        title="Couldn't load this site's import"
        line="The import itself is unaffected."
        onRetry={slot.retry}
      />
    )
  } else if (sourcesState.status === 'available' && slot.status === 'ready') {
    importSection = (
      <ImportHistory
        siteId={siteId}
        site={site}
        canManage={canManage}
        sources={sources}
        slot={slot}
        localUpload={localUpload}
        onLocalUpload={setLocalUpload}
        ga4Notice={ga4Notice}
        waitsForFirstVisit={importWaits === true}
        canEditSite={canEditSite}
      />
    )
  }

  return (
    <KitPage>
      {canManage && services && ServicesSection && <ServicesSection siteId={siteId} reads={services} />}
      {importSection}
      {canExport && (
        <ExportSection site={site} siteError={!!siteError} onRetrySite={retrySite} retryingSite={retryingSite} canManage={canManage} />
      )}
    </KitPage>
  )
}

/** The import section when it could not be read: what failed, that nothing changed, and Try again (§8.5). */
function ImportProblem({ title, line, onRetry }: { title: string; line: string; onRetry: () => void }) {
  return (
    <KitSection title="Import history" description={SECTION_LINE_EMPTY} icon={<ClockCounterClockwise />}>
      <KitRows>
        <KitRow
          label={title}
          caption={line}
          control={
            <Button variant="outline" size="sm" onClick={onRetry}>
              Try again
            </Button>
          }
        />
      </KitRows>
    </KitSection>
  )
}
