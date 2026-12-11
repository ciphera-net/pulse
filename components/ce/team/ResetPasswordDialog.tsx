'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button, Input, Modal, toast } from '@ciphera-net/facet'
import { HoldDialog } from '@ciphera-net/facet-hold'
import { Key } from '@phosphor-icons/react'
import { KitDialogTitle } from '@/components/settings/kit/Kit'
import { PASSWORD_DIDNT_MATCH } from '@/components/settings/pages/account/errors'
import type { OrganizationMember } from '@/lib/api/organization'
import { readStatus } from '@/lib/api/status'
import { isInvalidCredentials } from '@/lib/auth/tessera/errors'

/**
 * The server's admin resets a person's password (the Community Edition, since 10-12-2026: its server sends no email,
 * so a person who forgot theirs asks the admin). Opened from the person's row on Team, it is the hold dialog Remove
 * opens, with a key where Remove has its icon and the admin's own password asked again, since a reset could take an
 * account over. After the hold, the same frame shows the new password once, with Copy and Done.
 *
 * The new password lives in this dialog's state only: never logged, kept or put in an address, and dropped when the
 * dialog closes. Only Done closes it once the password shows, so a stray click or Escape cannot throw away the only
 * copy (another reset would then be the way back).
 *
 * Imported only from community/ files (community/components/settings/pages/team/edition.tsx), so the Cloud build never
 * loads it.
 */

const TOO_MANY_TRIES = 'Too many tries. Wait a few minutes, then try again.'
const COULD_NOT_RESET = "Couldn't reset the password. Try again."

/**
 * What a failed reset says inside the dialog: a wrong password in the email change's words, and too many tries (the
 * password check's limit or the reset's). Anything else is null: it is said in a toast.
 */
export function resetFailureLine(err: unknown): string | null {
  if (isInvalidCredentials(err)) return PASSWORD_DIDNT_MATCH
  if (readStatus(err) === 429) return TOO_MANY_TRIES
  return null
}

export interface ResetPasswordDialogProps {
  /** The person whose password is reset; null while the dialog is closed. */
  member: OrganizationMember | null
  /** How the page names the person in a dialog: the name alone, or "Teammate" and the id. Never a pronoun. */
  name: string
  /** The person's row, as Remove and Change role draw it. */
  person: ReactNode
  /** Checks the admin's own password, then asks the server for the person's new password, and answers it. */
  reset: (userId: string, adminPassword: string) => Promise<string>
  onClose: () => void
}

export function ResetPasswordDialog({ member, name, person, reset, onClose }: ResetPasswordDialogProps) {
  const open = member !== null
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  // The new password once the server has answered it: the dialog's second state, and the only copy there is.
  const [shown, setShown] = useState<string | null>(null)
  // The hold dialog closes itself once the reset's promise settles, with the close made before the answer arrived: it
  // reads this, which is current by then, so that close never drops the password it is about to show.
  const shownRef = useRef<string | null>(null)
  const fieldId = useId()
  const fieldLineId = useId()
  const shownLineId = useId()

  // Facet's Modal gives no focus back when it closes, and the hold dialog gives it back for its own half only. Done
  // closes the second half, so the button that opened the reset gets the focus back here.
  const opener = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (open) {
      if (!opener.current) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      return
    }
    const el = opener.current
    opener.current = null
    if (el && document.contains(el)) el.focus()
  }, [open])

  const close = () => {
    shownRef.current = null
    setShown(null)
    setPassword('')
    setError(null)
    onClose()
  }

  const confirm = async () => {
    if (!member) return
    setError(null)
    try {
      const next = await reset(member.user_id, password)
      shownRef.current = next
      setShown(next)
    } catch (err) {
      const line = resetFailureLine(err)
      if (line) setError(line)
      else toast.error(COULD_NOT_RESET)
      // Rejected, so the hold dialog stays open for another try.
      throw err
    } finally {
      // The admin's own password never outlives the try.
      setPassword('')
    }
  }

  const copy = async () => {
    if (shown === null) return
    try {
      await navigator.clipboard.writeText(shown)
      toast.success('Password copied')
    } catch {
      // No clipboard (a server on plain http) or a refused write: the password is selectable as it stands.
      toast.error("Couldn't copy the password. Select it and copy it by hand.")
    }
  }

  return (
    <>
      <HoldDialog
        open={open && shown === null}
        onOpenChange={(next) => {
          if (!next && shownRef.current === null) close()
        }}
        title={<KitDialogTitle icon={<Key weight="bold" />}>{`Reset ${name}'s password?`}</KitDialogTitle>}
        description={`${name} is signed out on every device, and the old password stops working. You get a new password to give ${name}, who can change it in Account.`}
        holdLabel="Hold to reset"
        icon={<Key weight="bold" className="h-4 w-4" aria-hidden="true" />}
        disabled={!password}
        error={error}
        onConfirm={confirm}
      >
        {person}
        <div className="mb-6" data-reset-field="">
          <label htmlFor={fieldId} className="block text-sm font-medium text-foreground">
            Your password
          </label>
          <p id={fieldLineId} className="mt-1 text-sm text-muted-foreground">
            Required to confirm it&apos;s you.
          </p>
          <Input
            id={fieldId}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            aria-describedby={fieldLineId}
            className="mt-3"
          />
        </div>
      </HoldDialog>

      <Modal
        isOpen={open && shown !== null}
        // The only copy of the password: Done closes it, never a click beside it or Escape.
        onClose={() => {}}
        title={
          <KitDialogTitle icon={<Key weight="bold" />} tone="orange">
            {`${name}'s new password`}
          </KitDialogTitle>
        }
        showCloseButton={false}
        className="max-w-[440px]"
        aria-describedby={shownLineId}
      >
        <div className="flex flex-col gap-4" data-reset-shown="">
          <div id={shownLineId} className="text-sm text-muted-foreground">
            {`Give it to ${name} yourself. ${name} signs in with it and can change it in Account. Pulse shows it only this once.`}
          </div>
          {person}
          <div className="mb-6 flex items-center justify-between gap-3 border border-neutral-800 bg-neutral-950 px-4 py-3">
            <span data-reset-password="" className="min-w-0 select-all break-all font-mono text-base tracking-[0.04em] text-foreground">
              {shown}
            </span>
            <Button variant="outline" className="shrink-0 px-3.5 text-sm" onClick={() => void copy()}>
              Copy
            </Button>
          </div>
          <div className="pt-1">
            <Button variant="outline" className="w-full text-sm" onClick={close}>
              Done
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}
