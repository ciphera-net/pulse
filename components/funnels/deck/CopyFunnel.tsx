'use client'

// Copy a funnel to other sites of the team (R141 (7), beta new-funnels): the dashboard widgets' own dialog
// (components/dashboard/widgets/CopyLayout.tsx), a box a site and one for all of them. Each site picked gets a funnel
// of the same name and steps; a site whose pages differ counts what matches there.

import { useState } from 'react'
import { Button, Checkbox, toast } from '@ciphera-net/facet'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { createFunnel, type Funnel } from '@/lib/api/funnels'
import { useSites } from '@/lib/swr/sites'
import { copyableSteps } from './model'

export default function CopyFunnel({ siteId, funnel, onClose }: { siteId: string; funnel: Funnel | null; onClose: () => void }) {
  return (
    <Dialog open={funnel !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      {/* The body mounts with the dialog, so each opening starts with nothing ticked. */}
      {funnel && <CopyBody siteId={siteId} funnel={funnel} close={onClose} />}
    </Dialog>
  )
}

function CopyBody({ siteId, funnel, close }: { siteId: string; funnel: Funnel; close: () => void }) {
  const { sites } = useSites()
  const others = sites.filter((s) => s.id !== siteId)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const all = others.length > 0 && picked.size === others.length
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const copy = async () => {
    setBusy(true)
    const steps = copyableSteps(funnel)
    const results = await Promise.allSettled([...picked].map((id) => createFunnel(id, { name: funnel.name, description: funnel.description, steps })))
    setBusy(false)
    const failed = results.filter((r) => r.status === 'rejected').length
    const done = results.length - failed
    if (failed === 0) toast.success(done === 1 ? 'Copied to 1 site.' : `Copied to ${done} sites.`)
    else toast.error(`Copied to ${done} of ${results.length} sites. Try the others again.`)
    close()
  }
  const label = picked.size === 0 ? 'Copy' : picked.size === 1 ? 'Copy to 1 site' : `Copy to ${picked.size} sites`
  return (
    <DialogContent className="flex max-h-[85vh] w-full flex-col gap-0 p-0 sm:max-w-[480px]" data-copy-funnel="">
      <div className="shrink-0 border-b border-border px-6 py-4">
        <DialogTitle className="text-lg font-semibold text-white">Copy this funnel to other sites</DialogTitle>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <DialogDescription className="text-sm text-neutral-400">Each site you pick gets a funnel with the same name and steps.</DialogDescription>
        {others.length === 0 ? (
          <p className="pt-5 text-sm text-neutral-400">This team has no other site.</p>
        ) : (
          <div className="mt-5 space-y-3">
            <Checkbox checked={all} indeterminate={picked.size > 0 && !all} onChange={() => setPicked(all ? new Set() : new Set(others.map((s) => s.id)))} label="All the team's other sites" />
            <div className="space-y-3 border-t border-border pt-3">
              {others.map((s) => (
                <div key={s.id}>
                  <Checkbox checked={picked.has(s.id)} onChange={() => toggle(s.id)} label={<span>{s.name} <span className="text-neutral-500">{s.domain}</span></span>} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="flex shrink-0 justify-end gap-2 border-t border-border px-6 py-3">
        <Button variant="outline" onClick={close}>Cancel</Button>
        <Button onClick={() => { void copy() }} disabled={picked.size === 0 || busy} data-copy-go="">
          {busy ? 'Copying' : label}
        </Button>
      </div>
    </DialogContent>
  )
}
