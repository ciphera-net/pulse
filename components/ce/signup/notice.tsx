'use client'

/**
 * The first run's notice about the daily check-in, in the words approved in wording round 2 (Community Edition plan
 * §17 A), in small print under the form (§18 block 1 A, where Cloud's sign-up has its Ciphera ID and Terms lines).
 */

/** §17 A, word for word. The setting's name is a configuration key, so it alone is set in the code type. */
export function NoticeText() {
  return (
    <>
      Once a day, this server tells Ciphera its version and a random install ID. We use it to count installs, and your
      dashboard uses the reply to tell you when a new version is out. Nothing about your sites or their visitors is
      sent. To turn it off, set <span className="font-mono text-[0.92em] text-neutral-300">PULSE_TELEMETRY=off</span>.
    </>
  )
}

/** Small print under the form, where Cloud's sign-up has its Ciphera ID and Terms lines. */
export function NoticeSmallPrint() {
  return (
    <p className="text-center text-xs leading-relaxed text-neutral-500" data-ce-notice="small">
      <NoticeText />
    </p>
  )
}
