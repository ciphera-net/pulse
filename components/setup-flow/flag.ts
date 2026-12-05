/**
 * The beta that turns the new setup flow on for a team (R3; pulse-backend's internal/features/betas.json names it):
 * the question and the setup screen on `/setup/install`, the setup inside a site's dashboard before its first visit,
 * and adding a site on `/sites/new`. Its own module, so the dashboard can read it without importing the setup pages.
 */
export const SETUP_FLOW_FLAG = 'setup-flow'
