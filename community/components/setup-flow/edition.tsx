'use client'

// * The setup flow's parts in the Community Edition (replaces components/setup-flow/edition.tsx). Its server sends no
// * email, so on a phone the question cannot email the person the link to this step (since 10-12-2026): it opens the
// * phone's share menu with the link (Messages, Mail, AirDrop, Notes), and copies the link where there is no share menu.
import { useSyncExternalStore, type ComponentType } from 'react'
import { Button, toast } from '@ciphera-net/facet'
import { Export } from '@phosphor-icons/react'
import { PHONE_SEND_BUTTON, SEND_LINE } from '@/components/setup-flow/phone'

/**
 * The address of this step on the computer: the site's own page, which shows its setup until the first visit, the
 * address Cloud's email carries (pulse-backend's setup link).
 */
export function stepAddress(origin: string, siteId: string): string {
  return `${origin}/sites/${encodeURIComponent(siteId)}`
}

const noChanges = () => () => {}
const canShareHere = () => typeof navigator.share === 'function'
/** Unknown while the server draws the page: it cannot tell which way the browser hands the link over. */
const unknownOnServer = () => null

function PhoneShareOrCopy({ siteId }: { siteId: string }) {
  const canShare = useSyncExternalStore<boolean | null>(noChanges, canShareHere, unknownOnServer)
  const address = () => stepAddress(window.location.origin, siteId)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address())
      toast.success('Link copied')
    } catch {
      toast.error("Couldn't copy the link. Try again.")
    }
  }

  const share = async () => {
    try {
      await navigator.share({ url: address() })
    } catch (err) {
      const name = (err as { name?: unknown } | null)?.name
      // Closing the share menu, or pressing again while it is open, does nothing.
      if (name === 'AbortError' || name === 'InvalidStateError') return
      // A share menu that would not open: the link is copied instead, so the person still has it.
      await copy()
    }
  }

  if (canShare === null) {
    // Its place is kept, with nothing in it to read or press, until the browser says which way it is.
    return (
      <div aria-hidden="true" className="invisible">
        <div className={PHONE_SEND_BUTTON} />
        <p className={SEND_LINE}>{' '}</p>
      </div>
    )
  }

  return canShare ? (
    <>
      <Button onClick={() => void share()} className={PHONE_SEND_BUTTON} data-phone-send="share">
        <Export aria-hidden="true" />
        Send the link to yourself
      </Button>
      <p className={SEND_LINE} data-phone-to="">
        Your phone&apos;s share menu opens. Then open the link on your computer.
      </p>
    </>
  ) : (
    <>
      <Button onClick={() => void copy()} className={PHONE_SEND_BUTTON} data-phone-send="copy">
        Copy the link
      </Button>
      <p className={SEND_LINE} data-phone-to="">
        Then open it on your computer to add the script.
      </p>
    </>
  )
}

export const PhoneLinkHandOff: ComponentType<{ siteId: string }> | null = PhoneShareOrCopy
