'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button, toast } from '@ciphera-net/facet'
import { Code, WarningCircle } from '@phosphor-icons/react'
import { KitBlock, KitRow, KitRows, KitSection } from '@/components/settings/kit/Kit'
import { CopyBlock } from '@/components/ui/CopyBlock'
import { LiveDot } from '@/components/dashboard/RealtimeOrb'
import { PlatformPicker, type PlatformPickerWords } from '@/components/sites/PlatformPicker'
import { getIntegration, integrationDocsUrl } from '@/lib/integrations'
import { docsUrl } from '@/lib/docs'
import { setSiteFramework } from '@/lib/api/sites'
import { useIngestHealth, useInstallStatus } from '@/lib/swr/dashboard'
import { CSP_DIRECTIVES, trackingScript } from '@/lib/tracking-script'
import { installPatch, patchAnswer, patchTemplate, type InstallPatch, type PatchTemplate } from '@/lib/install-patch'
import { FileQuestion, INSTALL_FILE_WORDS, InstallFileBlock, WordsText, applyWords, pluginIntro, settingsLead } from '@/components/sites/InstallFile'
import { scriptState, turnedAwayLine } from './status'
import { checkLimitLine, checkView } from './install-check'
import { CheckLineRow } from './CheckLineRow'
import { useInstallCheck } from '@/lib/swr/install-check'
import { useCan } from '@/lib/auth/permissions'
import { GitHubSettingsFlow, GitHubSettingsWayIn, useGitHubSettingsFlow } from '@/components/sites/github-edition'

/** The picker in the settings copy deck's words (§3.3); onboarding keeps its own. */
const SETTINGS_PICKER_WORDS: PlatformPickerWords = {
  heading: 'Which platform is your site on?',
  line: 'Pulse shows the code and the steps for it.',
  search: (count) => `Search ${count} platforms`,
  noMatch: (query) => (
    <>
      No platform called &ldquo;{query}&rdquo;. The script below works on any site where you can add a{' '}
      <code className="font-mono">&lt;script&gt;</code> tag.
    </>
  ),
  showAll: (count) => `Show all ${count} platforms`,
  showFewer: 'Show fewer',
}

const LINK = 'text-xs font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/**
 * Step 8's file in Settings' words (R233: the same block as the setup's; Pulse/docs/plans/08-12-2026-patch-download-
 * look-round.md, section 4): the lead with the floor, the question where the platform has one, the file with the
 * patch and the command in its foot, the line on where to run them, and the layout steps one click away. For
 * Docusaurus it stands under the plugin, as its second way.
 */
function FileBody({
  template,
  patch,
  answer,
  onAnswer,
  onLayout,
  plugin,
}: {
  template: PatchTemplate
  patch: InstallPatch
  answer: string
  onAnswer: (value: string) => void
  onLayout: () => void
  plugin: boolean
}) {
  return (
    <div className="space-y-3" data-install-file="">
      <p className="text-sm text-muted-foreground">{plugin ? pluginIntro(template, answer) : settingsLead(template, answer)}</p>
      {template.question && (
        <FileQuestion question={template.question} answer={answer} onAnswer={onAnswer} textClass="text-sm text-muted-foreground" codeClass="font-mono" />
      )}
      <InstallFileBlock patch={patch} copiedToast="Script copied" />
      <p className="text-xs text-muted-foreground">
        <WordsText words={applyWords(template)} codeClass="font-mono" />
      </p>
      {!plugin && (
        <button type="button" onClick={onLayout} className={LINK} data-install-file-layout="">
          {INSTALL_FILE_WORDS.layout}
        </button>
      )}
    </div>
  )
}

/**
 * General's "Tracking script" (settings overhaul R9, R7, R12; copy deck §3.3): a checklist of two lines, each a state
 * and its fact (data arriving; the script's place), then the script itself on demand. Before the first visit the
 * script starts shown, in the same place (R12: one page order in every state).
 *
 * The script's text is the same whatever the site's choices (tracker v1.9.0): the script takes them from the site's
 * saved settings, so a change applies without replacing the copy on the site.
 */
export function TrackingScriptSection({
  siteId,
  domain,
  siteKey,
  framework,
  onFrameworkSaved,
  fileSteps = false,
  github = false,
}: {
  siteId: string
  domain: string
  /** The site's key, written into the script as `data-site-key`. Undefined: the script is shown without one. */
  siteKey?: string
  /** The platform on record ('' or null for none). */
  framework: string | null | undefined
  onFrameworkSaved: () => void
  /**
   * The setup flow's beta (step 8): a code framework with a template in lib/install-patch.ts shows the file that adds
   * the script, its patch and its command, with its layout steps one click away. Off: the script as before.
   */
  fileSteps?: boolean
  /**
   * The GitHub App connection's beta, held by the page (R309): above a code framework's file, "Pull request on GitHub"
   * opens a pull request that adds it; a pull request started here comes back here, its screens in the file's place.
   */
  github?: boolean
}) {
  // Polls every few seconds while waiting for the first event, slowly after (lib/swr/dashboard.ts).
  const { data: install, error: installError, mutate: retryInstall } = useInstallStatus(siteId, { poll: true })
  const { data: ingest } = useIngestHealth(siteId)
  const [platformId, setPlatformId] = useState(framework ?? '')
  useEffect(() => setPlatformId(framework ?? ''), [framework])
  const platform = platformId ? getIntegration(platformId) : undefined
  // Step 8: the answer to each platform's question, by platform, and the platform whose layout steps were opened.
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [layoutFor, setLayoutFor] = useState<string | null>(null)
  const template = fileSteps ? patchTemplate(platform?.id) : null
  const answer = template ? patchAnswer(template, answers[template.platform]) : ''
  const patch = template && layoutFor !== template.platform ? installPatch(template.platform, domain, siteKey, answer) : null
  const fileBody = (plugin: boolean) =>
    template &&
    patch && (
      <FileBody
        template={template}
        patch={patch}
        answer={answer}
        onAnswer={(value) => setAnswers((a) => ({ ...a, [template.platform]: value }))}
        onLayout={() => setLayoutFor(template.platform)}
        plugin={plugin}
      />
    )

  // The install check (every team since 23-11-2026): "Check now" opens the homepage in a test browser and lists four
  // steps.
  const canEdit = useCan('sites.edit')
  // One SWR key with the dashboard's install banner (lib/swr/install-check.ts): a check started there shows here.
  const { check, run: runCheck, checking, limit } = useInstallCheck(siteId)
  const checkLines = checkView(check, domain)
  // Past the site's limit (R294) the button waits and one line says when it can run again; the latest check stays.
  const limitLine = limit === null ? null : checkLimitLine(limit)

  const state = scriptState(install, !!installError, domain)
  const waiting = state.kind === 'waiting'
  const [scriptOpen, setScriptOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  // Back from GitHub with a request started here: its screens stand where the file was (R309).
  const githubFlow = useGitHubSettingsFlow(siteId, github)
  // Before the first visit the script is the point of the section, so it starts shown (R12).
  useEffect(() => {
    if (waiting) setScriptOpen(true)
  }, [waiting])
  // A failed check that points at the script or its directives opens them.
  const openForCheck = checkLines?.openScript ?? false
  useEffect(() => {
    if (openForCheck) setScriptOpen(true)
  }, [openForCheck])

  // Picking a platform is saved at once rather than joining the save bar's draft: it rewrites the script on screen,
  // so a pick that waited for Save would show one platform's steps while the site recorded another. A failed write
  // is said and rolled back, never kept on screen.
  const pick = useCallback(
    (next: string) => {
      const previous = platformId
      setPlatformId(next)
      setSiteFramework(siteId, next)
        .then(() => onFrameworkSaved())
        .catch(() => {
          setPlatformId(previous)
          toast.error("Couldn't save your platform. Try again.")
        })
    },
    [platformId, siteId, onFrameworkSaved],
  )

  const copyDirectives = useCallback(async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(CSP_DIRECTIVES)
    } catch {
      toast.error("Couldn't copy. Select the text and copy it yourself.")
      return
    }
    toast.success('Directives copied')
  }, [])

  const turnedAway = turnedAwayLine(ingest?.rejected_last_7d, ingest?.causes)
  const guideUrl = platform ? integrationDocsUrl(platform) : null
  const isPlugin = platform?.installMethod === 'plugin'
  const caveat =
    platform && (platform.supportTier === 'plan-gated' || platform.supportTier === 'special-handling') ? platform.snippet?.note : undefined

  const checkButton =
    canEdit ? (
      <Button variant="outline" size="sm" onClick={() => void runCheck()} disabled={checking || limitLine !== null}>
        {checking ? 'Checking…' : 'Check now'}
      </Button>
    ) : undefined

  const stateRow = (() => {
    switch (state.kind) {
      case 'receiving':
        return <KitRow state icon={<LiveDot live here={state.here} />} tone="orange" label="Receiving data" caption={state.caption} control={checkButton} />
      case 'waiting':
        return <KitRow state icon={<LiveDot live={false} />} label="Waiting for the first visit" caption={state.caption} control={checkButton} />
      case 'quiet':
        return <KitRow state icon={<LiveDot live={false} />} label={state.label} control={checkButton} />
      case 'stopped':
        return (
          <KitRow
            state
            icon={<WarningCircle weight="fill" />}
            tone="orange"
            label={state.label}
            control={checkButton}
            caption={
              <>
                The script may have been removed, or an ad blocker or a Content Security Policy is stopping it.{' '}
                <a href={docsUrl('troubleshooting')} target="_blank" rel="noopener noreferrer" className={LINK}>
                  How to fix it
                </a>
              </>
            }
          />
        )
      case 'error':
        return (
          <KitRow
            state
            icon={<WarningCircle weight="fill" />}
            tone="orange"
            label="Couldn't check the script"
            control={<Button variant="outline" size="sm" onClick={() => void retryInstall()}>Try again</Button>}
          />
        )
      default:
        return <KitRow state icon={<LiveDot live={false} />} label="Checking…" />
    }
  })()

  return (
    <KitSection title="Tracking script" description="Add this script to your site to start counting visits." icon={<Code />}>
      <KitRows>
        {stateRow}
        {(checkLines || limitLine) && (
          <KitBlock>
            <div data-install-check="" className="space-y-3">
              {limitLine && (
                <p className="text-xs text-muted-foreground" data-check-limit="">
                  {limitLine}
                </p>
              )}
              {checkLines && <p className="text-xs text-muted-foreground">{checkLines.head}</p>}
              {checkLines && checkLines.lines.length > 0 && (
                <div>
                  {checkLines.lines.map((line) => (
                    <CheckLineRow key={line.key} line={line} />
                  ))}
                </div>
              )}
            </div>
          </KitBlock>
        )}
        {turnedAway && (
          <KitRow state icon={<WarningCircle weight="fill" />} tone="orange" label="Some events turned away" caption={turnedAway} />
        )}
        <KitRow
          icon={platform?.icon}
          logo={!!platform}
          label={platform ? `Script on ${platform.name}` : 'Pick your platform'}
          caption={
            patch && !isPlugin ? (
              // Step 8: the script now goes in the file below.
              <>In <span className="font-mono">{patch.path}</span></>
            ) : platform?.snippet?.label ? (
              <>In <span className="font-mono">{platform.snippet.label}</span></>
            ) : platform ? undefined : (
              'Pulse shows the exact script and where it goes.'
            )
          }
          control={
            <>
              <Button variant="outline" size="sm" onClick={() => setScriptOpen((o) => !o)} aria-expanded={scriptOpen}>
                {scriptOpen ? 'Hide script' : 'Show script'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPicking((p) => !p)} aria-expanded={picking}>
                {platform ? 'Change platform' : 'Pick platform'}
              </Button>
            </>
          }
        />
        {picking && (
          <KitBlock>
            <PlatformPicker
              value={platformId}
              onPick={pick}
              words={SETTINGS_PICKER_WORDS}
              footer={
                <button type="button" onClick={() => setPicking(false)} className="text-xs font-medium text-primary transition-colors ease-apple hover:text-primary/80">
                  Done
                </button>
              }
            />
          </KitBlock>
        )}
        {github && !githubFlow && scriptOpen && patch && GitHubSettingsWayIn && <GitHubSettingsWayIn siteId={siteId} domain={domain} />}
        {githubFlow && GitHubSettingsFlow && (
          <KitBlock>
            <GitHubSettingsFlow
              siteId={siteId}
              domain={domain}
              onFile={() => setScriptOpen(true)}
              onLayout={() => {
                if (template) setLayoutFor(template.platform)
                setScriptOpen(true)
              }}
            />
          </KitBlock>
        )}
        {scriptOpen && !githubFlow && (
          <KitBlock>
            <div data-kit-script="" className="space-y-3">
              {caveat && <p className="text-xs text-muted-foreground">{caveat}</p>}
              {isPlugin && platform?.snippet ? (
                <div className="space-y-3">
                  {platform.snippet.note && <p className="text-sm text-muted-foreground">{platform.snippet.note}</p>}
                  {platform.snippet.cta && (
                    <Button asChild size="sm">
                      <a href={platform.snippet.cta.url} target="_blank" rel="noopener noreferrer">{platform.snippet.cta.text}</a>
                    </Button>
                  )}
                  {fileBody(true)}
                </div>
              ) : patch ? (
                fileBody(false)
              ) : (
                <CopyBlock
                  label={platform?.snippet?.label ?? 'Tracking script'}
                  copyName="the tracking script"
                  code={trackingScript(domain, platform, siteKey)}
                  copiedToast="Script copied"
                />
              )}
              <div data-kit-csp="" className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">Does your site set a Content Security Policy? Add these two directives to it.</p>
                  <Button variant="outline" size="sm" onClick={() => void copyDirectives()}>Copy directives</Button>
                </div>
                <code className="block break-words font-mono text-[11px] text-muted-foreground">{CSP_DIRECTIVES}</code>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <a href={docsUrl('csp')} target="_blank" rel="noopener noreferrer" className={LINK}>
                    Guide to Content Security Policy and ad blockers
                  </a>
                  {platform && guideUrl && (
                    <a href={guideUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
                      How to install on {platform.name}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </KitBlock>
        )}
      </KitRows>
    </KitSection>
  )
}
