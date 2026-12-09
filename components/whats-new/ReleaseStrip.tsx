/**
 * A self-hosted server's newer release, at the top of What's new (Community Edition plan §18, block 6 A, picked
 * 07-12-2026 and built as drawn): the panel's update strip, worded for a release, with the release's notes in place
 * of Refresh. A security release is red. Shared by both editions; only the Community Edition has a notice to show
 * (components/whats-new/release-notice.ts and its community/ twin).
 */

/** A release newer than the server's own, as the daily check-in last heard of it. */
export interface ReleaseNotice {
  /** The release, as people read it ("1.1.0"). */
  version: string
  /** The release fixes a security issue: the strip's words and the button's dot are red. */
  security: boolean
  /** The release's notes, when the check-in named them. */
  releaseUrl: string | null
}

/** The strip's two lines, by kind of release (the words picked in the options round). */
export function releaseWords({ version, security }: ReleaseNotice): { title: string; body: string } {
  return security
    ? { title: `Pulse ${version} fixes a security issue`, body: 'Update your server soon.' }
    : { title: `Pulse ${version} is out`, body: 'Update your server to get it.' }
}

export function ReleaseStrip({ notice }: { notice: ReleaseNotice }) {
  const { title, body } = releaseWords(notice)
  return (
    <div
      data-testid="release-strip"
      className="flex items-center justify-between gap-3 border-b border-border bg-neutral-900 px-4 py-2.5"
    >
      <span className="flex items-start gap-2">
        <span
          aria-hidden="true"
          className={`mt-1 h-2 w-2 shrink-0 rounded-full ${notice.security ? 'bg-red-500' : 'bg-brand-orange'}`}
        />
        <span className="flex flex-col">
          <span className={`text-xs font-medium ${notice.security ? 'text-red-400' : 'text-white'}`}>{title}</span>
          <span className="text-xs text-neutral-400">{body}</span>
        </span>
      </span>
      {notice.releaseUrl && (
        <a
          href={notice.releaseUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-none bg-brand-orange px-3 py-1.5 text-xs font-medium text-white transition-colors ease-apple hover:bg-brand-orange-button-hover"
        >
          Release notes
        </a>
      )}
    </div>
  )
}
