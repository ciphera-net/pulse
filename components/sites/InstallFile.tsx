'use client'

// Step 8's file in a code project (PUL-103, rulings R199 to R201 and R233 to R235): the file that adds the script,
// shown as text in the app's code block, with "Download as a patch" and "Copy the terminal command" in the block's
// own foot (O3), the same bytes in all three. The setup's "I add it myself" and Settings' Tracking script draw it from
// these parts, each in its own look; the file, the patch and the command come from lib/install-patch.ts.
// Words: Pulse/docs/plans/08-12-2026-patch-download-look-round.md, section 4 (R234). The floor, question and
// second-sentence words for Nuxt, Gatsby, Remix and React Router follow that section's own sentences.
import { useEffect, useRef, useState } from 'react'
import { CheckIcon, CopyIcon, DownloadIcon, Switcher, toast } from '@ciphera-net/facet'
import { COPY_ACTION, CopyBlock } from '@/components/ui/CopyBlock'
import { wordsText, type InstallPatch, type PatchQuestion, type PatchTemplate, type Words } from '@/lib/install-patch'

export const INSTALL_FILE_WORDS = {
  step: 'Add this file to your project.',
  /** R200, ruled. */
  download: 'Download as a patch',
  /** R200, ruled. */
  command: 'Copy the terminal command',
  copied: 'Copied',
  commandCopied: 'Command copied to clipboard',
  // The setup's own sentence for a copy the browser refused ("Couldn't copy the prompt. Try again.").
  commandFailed: "Couldn't copy the command. Try again.",
  apply: "Apply the patch or paste the command in your site's folder.",
  /** R201, ruled: today's steps for the same platform, one click away. */
  layout: 'Add the tag to your layout yourself',
} as const

/** The floor above the download (R201), on the setup: "This file needs Next.js 15.3 or newer. ..." */
export const floorLine = (template: PatchTemplate, answer: string): string =>
  `This file needs ${template.floor(answer)} or newer. It adds the script only in a production build.`

/** The same floor as Settings' lead line, which carries the step's own sentence. */
export const settingsLead = (template: PatchTemplate, answer: string): string =>
  `Add this file to your project. It needs ${template.floor(answer)} or newer and adds the script only in a production build.`

/** Docusaurus: the plugin stays first (R201), and the file is the second way, inside the plugin's step. */
export const pluginIntro = (template: PatchTemplate, answer: string): string =>
  `If you'd rather not install the plugin, add this file instead. It needs ${template.floor(answer)} or newer and adds the script only in a production build.`

/** The line under the block: where to run it, then what to do when the project has a file of that role already. */
export const applyWords = (template: PatchTemplate): Words => (template.exists ? [`${INSTALL_FILE_WORDS.apply} `, ...template.exists] : [INSTALL_FILE_WORDS.apply])

/** Words with their code names in the code face (each surface passes its own). */
export function WordsText({ words, codeClass }: { words: Words; codeClass: string }) {
  return (
    <>
      {words.map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : (
          <span key={i} className={codeClass}>
            {part.code}
          </span>
        ),
      )}
    </>
  )
}

/**
 * The question asked where one file name cannot fit every project (R201, R235), on the page's own switcher in Facet's
 * neutral tone: the route tabs above it on the setup carry the orange tone, and two orange blocks would compete.
 */
export function FileQuestion({
  question,
  answer,
  onAnswer,
  textClass,
  codeClass,
}: {
  question: PatchQuestion
  answer: string
  onAnswer: (value: string) => void
  textClass: string
  codeClass: string
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3" data-install-file-question="">
      <p className={textClass}>
        <WordsText words={question.words} codeClass={codeClass} />
      </p>
      <Switcher
        tone="neutral"
        aria-label={wordsText(question.words)}
        options={question.choices.map((c) => ({ value: c.value, label: c.label }))}
        value={answer}
        onChange={onAnswer}
      />
    </div>
  )
}

/**
 * Downloads the patch from the page itself: a Blob, an object address and a click, so nothing is asked of a server.
 * The file is named for the site and the platform (`pulse-<domain>-<platform>.patch`, design section 5).
 */
export function downloadPatch(patch: InstallPatch): void {
  const url = URL.createObjectURL(new Blob([patch.diff], { type: 'text/x-patch' }))
  const link = document.createElement('a')
  link.href = url
  link.download = patch.name
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  // The click has handed the file to the browser; the address goes once the browser has read it.
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** "Download as a patch" and "Copy the terminal command", in Copy's own style, for the block's foot (R233, O3). */
export function FileActions({ patch, onTaken }: { patch: InstallPatch; onTaken?: () => void }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
      await navigator.clipboard.writeText(patch.command)
    } catch {
      toast.error(INSTALL_FILE_WORDS.commandFailed)
      return
    }
    setCopied(true)
    toast.success(INSTALL_FILE_WORDS.commandCopied)
    onTaken?.()
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 2000)
  }
  return (
    <>
      <button
        type="button"
        className={COPY_ACTION}
        onClick={() => {
          downloadPatch(patch)
          onTaken?.()
        }}
        data-install-file-download=""
      >
        <DownloadIcon className="w-3.5 h-3.5" />
        {INSTALL_FILE_WORDS.download}
      </button>
      <button type="button" className={COPY_ACTION} onClick={() => void copy()} data-install-file-command="">
        {copied ? <CheckIcon className="w-3.5 h-3.5" /> : <CopyIcon className="w-3.5 h-3.5" />}
        {copied ? INSTALL_FILE_WORDS.copied : INSTALL_FILE_WORDS.command}
      </button>
    </>
  )
}

/** The file in the app's code block: its path as the label, its text, Copy, and the two actions in the foot. */
export function InstallFileBlock({
  patch,
  copiedToast,
  onTaken,
  className,
}: {
  patch: InstallPatch
  copiedToast: string
  /** The file was taken: copied, downloaded as a patch, or copied as a command. */
  onTaken?: () => void
  className?: string
}) {
  return (
    <CopyBlock
      label={patch.path}
      code={patch.text}
      copiedToast={copiedToast}
      onCopy={onTaken}
      className={className}
      foot={<FileActions patch={patch} onTaken={onTaken} />}
    />
  )
}
