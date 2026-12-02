/**
 * The Unleash flag of the beta monitoring-on-by-default (pulse-backend internal/features): uptime monitoring and a
 * weekly performance check switch on by themselves at a site's first event, and performance checks run weekly or
 * monthly. In a file of its own so the pages that read it import no extra name from lib/swr or lib/api, which their
 * public-reads guards pin.
 */
export const MONITORING_DEFAULT_FLAG = 'monitoring-on-by-default'
