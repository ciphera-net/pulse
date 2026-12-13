// * The GitHub App connection's parts, as the shared screens reach them ("Open a pull request on GitHub"; design
// * Pulse/docs/plans/10-12-2026-github-app-connection-design.md). Cloud only: the App is Ciphera's, the Community
// * Edition holds none and keeps its server's switch engaged, so its build replaces this file with
// * community/components/sites/github-edition.tsx, which has none of them, and components/github-connect/ and
// * lib/api/github-connect.ts are left out of it (scripts/community-edition.mjs, LEFT_OUT). Every consumer handles a
// * part that is null, and each part draws nothing without the beta `github-connect`.
import type { ComponentType, ReactNode } from 'react'
import { useGitHubConnectionRow as useConnectionRowImpl } from '@/components/github-connect/ConnectionRow'
import { GitHubReturnHandler as ReturnHandler } from '@/components/github-connect/GitHubReturn'
import {
  GitHubSettingsFlow as SettingsFlow,
  GitHubSettingsWayIn as SettingsWayIn,
  useGitHubSettingsBeta as useSettingsBetaImpl,
  useGitHubSettingsFlow as useSettingsFlowImpl,
} from '@/components/github-connect/settings'
import { GitHubSetupScreen as SetupScreen, GitHubWayIn as WayIn } from '@/components/github-connect/setup'
import { GitHubSitesNotice as SitesNotice } from '@/components/github-connect/SitesNotice'

export interface GitHubSite {
  id: string
  domain: string
}

/** The setup's "I add it myself": the row above the file block. */
export const GitHubWayIn: ComponentType<{ site: GitHubSite }> | null = WayIn

/** The setup's route body, or the GitHub screens in its place. */
export const GitHubSetupScreen: ComponentType<{ site: GitHubSite; onLayout: () => void; codeClass?: string; children: ReactNode }> | null = SetupScreen

/** Site settings: the beta, held as the page holds its others (null until known). */
export const useGitHubSettingsBeta: () => boolean | null = useSettingsBetaImpl

/** Site settings: whether the GitHub screens stand in Tracking script for the site now. */
export const useGitHubSettingsFlow: (siteId: string, enabled: boolean) => boolean = useSettingsFlowImpl

/** Site settings, Tracking script: "Pull request on GitHub", above the file. */
export const GitHubSettingsWayIn: ComponentType<{ siteId: string; domain: string }> | null = SettingsWayIn

/** Site settings, Tracking script: the screens of a request that came back there. */
export const GitHubSettingsFlow: ComponentType<{ siteId: string; domain: string; onFile: () => void; onLayout: () => void }> | null = SettingsFlow

/**
 * Site settings, Connections: the GitHub row, whether the page may draw, and the section's line while it is there.
 * `timezone` is the site's, for the row's date.
 */
export const useGitHubConnectionRow: (
  siteId: string,
  enabled: boolean,
  timezone?: string | null,
) => { row: ReactNode; settled: boolean; line: string | null } = useConnectionRowImpl

/** The sites page: the line for a return from GitHub with no request. */
export const GitHubSitesNotice: ComponentType | null = SitesNotice

/** A site's page: hands a return from GitHub to the screens of the page it was started on. */
export const GitHubReturnHandler: ComponentType<{ siteId: string }> | null = ReturnHandler
