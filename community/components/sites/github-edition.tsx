// * The GitHub App connection's parts in the Community Edition (replaces components/sites/github-edition.tsx): none.
// * The App is Ciphera's: a self-hosted Pulse holds none, and its server keeps the connection's switch engaged, so no
// * screen offers a pull request on GitHub, no site page reads a return from it, and Site settings has no GitHub row.
import type { ComponentType, ReactNode } from 'react'

export interface GitHubSite {
  id: string
  domain: string
}

export const GitHubWayIn: ComponentType<{ site: GitHubSite }> | null = null

export const GitHubSetupScreen: ComponentType<{ site: GitHubSite; onLayout: () => void; codeClass?: string; children: ReactNode }> | null = null

export const useGitHubSettingsBeta: () => boolean | null = () => false

export const useGitHubSettingsFlow: (siteId: string, enabled: boolean) => boolean = () => false

export const GitHubSettingsWayIn: ComponentType<{ siteId: string; domain: string }> | null = null

export const GitHubSettingsFlow: ComponentType<{ siteId: string; domain: string; onFile: () => void; onLayout: () => void }> | null = null

export const useGitHubConnectionRow: (
  siteId: string,
  enabled: boolean,
  timezone?: string | null,
) => { row: ReactNode; settled: boolean; line: string | null } = () => ({
  row: null,
  settled: true,
  line: null,
})

export const GitHubSitesNotice: ComponentType | null = null

export const GitHubReturnHandler: ComponentType<{ siteId: string }> | null = null
