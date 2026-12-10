'use client'

/** The Pulse sign-up page, step 1: the field the page opens with, what the look-up says, and the site once chosen. */

import { useState } from 'react'
import { ArrowRight, Check, CircleNotch, Globe } from '@phosphor-icons/react'
import { Button } from '@ciphera-net/facet'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ce/ui/input-group'
import { SkeletonCard } from '@/components/skeleton/primitives'
import { WORDS } from '@/lib/ce/signup/words'
import type { FirstRunFlow } from './flow'
import { rise } from './motion'

/**
 * A site's icon, asked of the icon service by address. The service answers with an image or with nothing at all, so
 * an icon that does not load gives way to the globe, as a site with no icon does.
 */
export function SiteIcon({ icon, className = 'h-10 w-10', glyph = 'h-6 w-6' }: { icon: string | null; className?: string; glyph?: string }) {
  // Remembered per address: a new site gets a new try.
  const [failed, setFailed] = useState<string | null>(null)
  return (
    <span className={`flex shrink-0 items-center justify-center border border-border bg-neutral-900 ${className}`}>
      {icon && failed !== icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={icon} alt="" className={glyph} onError={() => setFailed(icon)} />
      ) : (
        <Globe className={`${glyph} text-neutral-500`} />
      )}
    </span>
  )
}

/**
 * The field the page opens with: an address, and the button that looks it up. `surface` is the field's fill: a look
 * where the field stands in front of a scene passes its glass.
 */
export function SiteField({
  flow,
  autoFocus = true,
  surface = 'bg-white/[0.02]',
}: {
  flow: FirstRunFlow
  autoFocus?: boolean
  surface?: string
}) {
  // Taken out of the flow before it is handed to `ref`: the linter treats an object whose property is used as a ref as
  // a ref itself, and would then refuse every other read of the flow in this part.
  const { bindSite } = flow
  return (
    <form onSubmit={flow.submitSite}>
      <InputGroup className={`h-14 ${surface}`}>
        <InputGroupAddon align="inline-start" className="pl-4">
          <Globe className="!size-5 text-neutral-500" />
        </InputGroupAddon>
        <InputGroupInput
          ref={bindSite}
          value={flow.site}
          onChange={(e) => flow.typeSite(e.target.value)}
          onPaste={flow.pasteSite}
          onBlur={flow.blurSite}
          autoFocus={autoFocus}
          placeholder="yoursite.com"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Your site's address"
          aria-invalid={flow.lookup.state === 'invalid' || undefined}
          className="h-full text-lg md:text-lg"
        />
        {/* !mr-0: Facet pulls an addon that holds a button 0.4rem outwards, which put this one flush against the
            field's right border. The button now keeps 6 px from the top, the bottom and the right. */}
        <InputGroupAddon align="inline-end" className="!mr-0 pr-[5px]">
          <Button
            type="submit"
            disabled={flow.looking}
            aria-label="Look up this site"
            className="h-11 w-11 rounded-none p-0 [&_svg]:size-5"
          >
            {flow.looking ? <CircleNotch className="animate-spin" /> : <ArrowRight weight="bold" />}
          </Button>
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}

/**
 * What the look-up says while the person is still on the site step: a hint, the wait, or a site that did not open.
 * Before all of them, a page opened without the right setup code says that the first account is made from the address
 * setup.sh printed (the ruled sentence, in the line the field's own refusal uses).
 */
export function LookupNote({ flow, surface = 'border border-border bg-card' }: { flow: FirstRunFlow; surface?: string }) {
  const { lookup } = flow
  if (flow.codeRefused) {
    return (
      <p role="alert" className="text-sm text-red-400" style={rise(200)}>
        {WORDS.setupCode}
      </p>
    )
  }
  if (lookup.state === 'idle') return null
  if (lookup.state === 'invalid') {
    return (
      <p className="text-sm text-red-400" style={rise(200)}>
        Enter an address like example.com.
      </p>
    )
  }
  if (lookup.state === 'looking') {
    return (
      <div className={`flex items-center gap-3.5 px-4 py-3 ${surface}`} style={rise(200)}>
        <SkeletonCard className="h-10 w-10 shrink-0" />
        <span className="text-sm text-neutral-400">Looking at {lookup.host}</span>
      </div>
    )
  }
  return (
    <div className={`px-4 py-4 ${surface}`} style={rise()}>
      <p className="text-[15px] font-medium text-white">Pulse could not open {lookup.host}.</p>
      <p className="mt-1 text-sm text-neutral-400">
        Check the spelling. If the site is not live yet, you can go on with this address.
      </p>
      <Button variant="outline" onClick={flow.keepAddress} className="mt-3 h-10 rounded-none px-4 text-sm font-medium">
        Use this address
      </Button>
    </div>
  )
}

/** The site the person goes on with, once it is chosen: its icon, its own name, what it runs, and a way back. */
export function SiteChip({ flow, glass = false }: { flow: FirstRunFlow; glass?: boolean }) {
  const site = flow.chosen
  if (!site) return null
  const locked = flow.busy
  // Inside a glass sheet a solid card would be a hole in the glass: there it is a lighter pane with the ink's hairline.
  const surface = glass ? 'border border-white/[0.08] bg-white/[0.04]' : 'border border-border bg-card'
  return (
    <div className={`flex items-center justify-between gap-4 px-4 py-3 ${surface}`} style={rise()}>
      <span className="flex min-w-0 items-center gap-3.5">
        <SiteIcon icon={site.icon} />
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="truncate text-[15px] font-medium text-white">{site.name ?? site.host}</span>
            {site.reached && (
              <span className="flex shrink-0 items-center gap-1 text-xs text-neutral-400">
                <Check weight="bold" className="h-3.5 w-3.5 text-brand-orange" />
                Found
              </span>
            )}
          </span>
          <span className="block break-words text-sm text-neutral-400">
            {!site.reached
              ? 'Pulse could not open this address yet'
              : site.runs
                ? `${site.host} runs on ${site.runs}`
                : site.host}
          </span>
        </span>
      </span>
      <button
        type="button"
        onClick={flow.changeSite}
        disabled={locked}
        className="shrink-0 text-sm text-neutral-400 underline-offset-4 hover:text-white hover:underline disabled:cursor-not-allowed disabled:text-neutral-600 disabled:no-underline"
      >
        Change
      </button>
    </div>
  )
}
