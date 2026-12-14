'use client'

// The parts every GitHub screen is drawn from: the setup's own (its pane, its tile, its grey line and text link, its
// numbered step, its code face) with the class strings the look round read from the live app and drew with
// (Pulse/docs/data/12-12-2026-github-app-look-round/mocklib.js). Colour lives in a dot or a word, never in a panel:
// a state is a pane with a dot, a title, a line and its ways on, and the dot is coral only where something failed.
import type { ReactNode } from 'react'
import { Button } from '@ciphera-net/facet'
import { ArrowUpRight, GithubLogo } from '@phosphor-icons/react'
import { PANE } from '@/components/setup-flow/scene'
import { SkeletonLine } from '@/components/skeleton/primitives'
import type { Words } from '@/lib/install-patch'
import { WORDS } from './words'

export { PANE }
export const GREY = 'text-sm leading-relaxed text-neutral-400'
export const TEXT_LINK = 'shrink-0 text-sm text-neutral-400 underline-offset-4 hover:text-white hover:underline'
const LINK_WHITE = 'text-sm font-medium text-neutral-200 underline-offset-4 hover:text-white hover:underline'
export const CODE = 'font-mono text-[13px] text-neutral-100'
export const BUTTON = 'h-10 rounded-none px-4 text-sm'

export const GitHubMark = ({ className }: { className?: string }) => <GithubLogo weight="fill" className={className} aria-hidden="true" />

/** The route card's square for a mark: the platform row's own. */
export function Tile({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center border border-white/[0.1] bg-white/[0.03] text-white [&_svg]:h-[18px] [&_svg]:w-[18px]">
      {children}
    </span>
  )
}

/** Words with their code parts in the code face. */
export function WordsLine({ words }: { words: Words }) {
  return (
    <>
      {words.map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : (
          <span key={i} className={CODE} data-code="">
            {part.code}
          </span>
        ),
      )}
    </>
  )
}

/** A text action in the setup's link style. */
export function TextButton({ children, onClick, className = '' }: { children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={`${TEXT_LINK} ${className}`.trim()}>
      {children}
    </button>
  )
}

export function Primary({ children, onClick, loading, disabled }: { children: ReactNode; onClick: () => void; loading?: boolean; disabled?: boolean }) {
  return (
    <Button onClick={onClick} isLoading={loading} disabled={disabled} className={BUTTON}>
      {children}
    </Button>
  )
}

export function Outline({ children, onClick, loading, disabled }: { children: ReactNode; onClick: () => void; loading?: boolean; disabled?: boolean }) {
  return (
    <Button variant="outline" onClick={onClick} isLoading={loading} disabled={disabled} className={BUTTON}>
      {children}
    </Button>
  )
}

/**
 * A link that leaves Pulse for GitHub, in a new tab, with no referrer (S20): the pull request, the App's page, the
 * page that changes which repositories the App reaches.
 */
export function OutLink({ href, children, strong = false, className = '' }: { href: string; children: ReactNode; strong?: boolean; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={`group ${strong ? LINK_WHITE : TEXT_LINK} inline-flex items-center gap-1.5 ${className}`.trim()}>
      {children}
      {/* Every outbound arrow turns orange while its link is hovered (PUL-22). */}
      <ArrowUpRight className="!h-3.5 !w-3.5 text-neutral-500 group-hover:text-brand-ink" aria-hidden="true" />
    </a>
  )
}

export type Tone = 'live' | 'off' | 'broken'

export function Dot({ tone }: { tone: Tone }) {
  return (
    <span className="relative flex h-2 w-2" aria-hidden="true">
      <span className={`relative inline-flex h-2 w-2 rounded-full ${tone === 'live' ? 'bg-brand-orange' : tone === 'broken' ? 'bg-destructive' : 'bg-neutral-400'}`} />
    </span>
  )
}

/** The head of the pull request's screens: the platform row's shape, with the way back to the file. */
export function Head({ line, onBack }: { line?: ReactNode; onBack?: () => void }) {
  return (
    <div className={`flex items-center justify-between gap-4 px-4 py-3 max-sm:flex-wrap max-sm:gap-y-1.5 ${PANE}`} data-github-head="">
      <span className="flex min-w-0 items-center gap-3.5">
        <Tile>
          <GitHubMark />
        </Tile>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-medium text-white">{WORDS.head}</span>
          {line && <span className="block break-words text-sm text-neutral-400">{line}</span>}
        </span>
      </span>
      {onBack && (
        <TextButton onClick={onBack} className="max-sm:basis-full max-sm:pl-[50px] max-sm:text-left">
          {WORDS.back}
        </TextButton>
      )}
    </div>
  )
}

/** A state of the screens: the "seen" panel's shape. A pane, a mark, a title, a line, then the ways on. */
export function StatePane({
  tone,
  mark,
  title,
  line,
  extra,
  actions,
  kind,
}: {
  tone: Tone
  mark?: ReactNode
  title: ReactNode
  line?: ReactNode
  extra?: ReactNode
  actions?: ReactNode
  /** Names the state for the checks (`data-github-state`). */
  kind: string
}) {
  return (
    <div className={`flex gap-3.5 px-4 py-3.5 ${PANE}`} data-github-state={kind} role="status">
      <span
        className={`mt-1 flex h-5 w-4 shrink-0 items-center justify-center ${tone === 'live' ? 'text-primary' : tone === 'broken' ? 'text-destructive' : 'text-muted-foreground'} [&_svg]:h-4 [&_svg]:w-4`}
      >
        {mark ?? <Dot tone={tone} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-medium text-white">{title}</p>
        {line && <p className={`mt-1 ${GREY}`}>{line}</p>}
        {extra}
        {actions && <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3">{actions}</div>}
      </div>
    </div>
  )
}

/** A numbered step, as the setup's routes draw theirs (components/setup-flow/routes.tsx, Step). */
export function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center border border-white/[0.12] text-xs font-medium tabular-nums text-neutral-300">
        {n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-6 text-neutral-200">{children}</p>
      </div>
    </li>
  )
}

/** What the person reads before the browser goes to GitHub (screen 2): four facts, two to a row from `sm` up. */
export function Facts() {
  return (
    <div className="grid gap-x-8 sm:grid-cols-2" data-github-facts="">
      {WORDS.facts.map((f) => (
        <div key={f.title} className="flex items-start gap-3 py-2">
          <span className="flex h-5 w-4 shrink-0 items-center justify-center text-muted-foreground">
            <Dot tone="off" />
          </span>
          <div className="min-w-0">
            <span className="block text-sm font-medium text-foreground">{f.title}</span>
            <p className="mt-0.5 max-w-[56ch] text-xs text-muted-foreground">{f.line}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

/** A pane holding its place while a read is on its way: no words, the app's own skeleton pieces (one row each). */
export function LoadingPane({ rows = 3 }: { rows?: number }) {
  return (
    <div className={`px-4 py-3 ${PANE}`} aria-busy="true" data-github-loading="">
      <SkeletonRows rows={rows} />
    </div>
  )
}

/** List rows still on their way, each the height of a repository's row. */
export function SkeletonRows({ rows }: { rows: number }) {
  return (
    <div className="space-y-2" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonLine key={i} className="h-9" />
      ))}
    </div>
  )
}
