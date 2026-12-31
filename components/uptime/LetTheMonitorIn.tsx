import { MONITOR_ADDRESS, MONITOR_USER_AGENT } from './uptimeMetrics'

const CODE = 'whitespace-nowrap font-mono text-neutral-300'

/**
 * What to change in a firewall that turned the checker away. A check runs from Geneva, or from up to three of five
 * places. Geneva's checks leave from one address that never changes, so a check from Geneva alone is let in by it.
 * The other places have none, so once a check runs from one of them the name every check carries is what lets it in.
 */
export function LetTheMonitorIn({ places, className }: { places: readonly string[] | null | undefined; className?: string }) {
  const genevaAlone = !places?.some((place) => place !== 'gva')
  const address = <span className={CODE} translate="no">{MONITOR_ADDRESS}</span>
  const name = <span className={CODE} translate="no">{MONITOR_USER_AGENT}</span>
  return (
    <p className={className} data-let-monitor-in={genevaAlone ? 'address' : 'name'}>
      {genevaAlone ? (
        <>
          To let the monitor through, allow the address {address} in your firewall. In Cloudflare that is an IP Access
          rule with the action Allow. The monitor identifies itself as {name}.
        </>
      ) : (
        <>
          To let the monitor through, allow requests with the user agent {name} in your firewall. In Cloudflare that is
          a custom rule with the action Skip; Bot Fight Mode has to be off, as no rule can skip it. Only the checks from
          Geneva come from a fixed address, {address}.
        </>
      )}
    </p>
  )
}
