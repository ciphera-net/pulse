'use client'
// A check's delete (beta uptime-module), as a funnel's (components/funnels/DeleteFunnelDialog.tsx): facet-hold's
// HoldDialog, with what goes with the check said, since its history goes too and cannot be brought back.
import { HoldDialog } from '@ciphera-net/facet-hold'
import { Trash } from '@phosphor-icons/react'
import { Own } from '@/lib/own-words'

export function DeleteCheckDialog({ open, name, onCancel, onConfirm }: { open: boolean; name: string; onCancel: () => void; onConfirm: () => void }) {
  return (
    <HoldDialog
      open={open}
      onOpenChange={(next) => { if (!next) onCancel() }}
      title={<span>Delete &quot;<Own>{name}</Own>&quot;?</span>}
      description="Its checks, its days and its incidents are deleted with it."
      holdLabel="Hold to delete"
      icon={<Trash weight="bold" className="h-4 w-4" aria-hidden="true" />}
      onConfirm={onConfirm}
    />
  )
}
