/**
 * The beta every GitHub screen waits for (pulse-backend's internal/features/betas.json; off in production with no
 * strategy for now). `useFeature` answers null until /me has: a screen renders nothing until it is true, so the beta
 * never flashes on and off, and an error keeps it closed.
 */
export const GITHUB_CONNECT_FLAG = 'github-connect'
