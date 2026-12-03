/**
 * The dashboard's own part of the betas. The list of betas itself (each beta's Unleash flag and its name) is
 * pulse-backend's internal/features/betas.json, read through GET /api/v1/me (`betas`, read with useBetas in
 * lib/features.ts): the Beta tab names the betas from there. Unleash decides which teams have each beta on (each
 * team's `features` in /me, read with useFeature).
 *
 * `BETA_REVALIDATES` lists, by flag, the SWR keys (by their first element) of lists the server decides per team from
 * that flag: the Beta tab re-reads them after a switch, so the beta shows without a reload. A beta whose screens read
 * useFeature (lib/features.ts) needs no entry, because the switch writes /me. An entry leaves when its beta goes to
 * everyone.
 */
export const BETA_REVALIDATES: Readonly<Record<string, readonly string[]>> = {
  // The server lists GA4 among a site's import sources only while this flag is on for the team
  // (lib/import/useImportSources.ts).
  'ga4-import': ['importSources'],
}
