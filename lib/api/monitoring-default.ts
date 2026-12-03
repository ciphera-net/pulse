import apiRequest from './client'

/**
 * Whether a site's uptime monitoring and performance checks will switch on by themselves when the site sends its first
 * event (the beta monitoring-on-by-default). pulse-backend's GET /sites/:id/monitoring-default answers it with the
 * rule its switch-on job runs: each is true while the site has sent no event, nobody has set that feature up yet (no
 * monitor of any kind, no performance settings, on or off), and the job is switching sites on. The route is closed
 * (404) for a team without the beta.
 */
export interface MonitoringDefault {
  uptime: boolean
  performance: boolean
}

/** What a page knows without asking: neither turns on by itself. */
export const NEITHER_STARTS: MonitoringDefault = { uptime: false, performance: false }

export function getMonitoringDefault(siteId: string): Promise<MonitoringDefault> {
  return apiRequest<MonitoringDefault>(`/sites/${siteId}/monitoring-default`)
}
