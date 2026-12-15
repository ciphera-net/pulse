// Every visible string of the GitHub App connection's screens, in one place.
//
// The board's lines are the build's words (the look round, Pulse/docs/data/12-12-2026-github-app-look-round/mocklib.js;
// R310: "as drawn, one fresh pass"), set here verbatim. The lines the board did not draw are marked R317 where they
// stand: each went through the humanizer pass and was ruled as drafted in the words round (R317, 14-12-2026). One board
// line was not true and was replaced (R316: the list's limit). A string
// that names code (a path, a branch, a folder) carries it as a `{ code }` part, set in the code face on the screen.
import type { Words } from '@/lib/install-patch'

/** The App's public name on GitHub (R284). */
export const APP_NAME = 'Pulse Analytics App'

// The App's own page on GitHub is never written here: the screens link to the address the server answers for the App
// it is configured with (`app_url` of 5.3 and 5.7, `manage_url` of 5.8; the test App on staging), and to no App at all
// when it answers none.

/**
 * The name the server gives the branch first (pulse-backend's ghBranchName; a taken name moves on to `-2` and up to
 * `-5`). The preview says it before anything is written; once the pull request is open, the screens name the branch
 * the server answered (5.6, 5.7), never this one.
 */
export const BRANCH = 'pulse/add-analytics'

export const WORDS = {
  // ---- the way in (R306, R307) ----
  way: {
    title: 'Let Pulse open a pull request',
    line: 'Pulse adds this file on a new branch of your GitHub repository. You review it and merge it.',
    button: 'Open a pull request',
    or: 'Or add the file yourself.',
  },
  before: {
    title: 'Before you go to GitHub',
    line: 'Pulse adds this file on a new branch of your repository. You review it and merge it.',
    continue: 'Continue to GitHub',
    notNow: 'Not now',
  },
  facts: [
    {
      title: 'What GitHub asks',
      line: `GitHub asks you to install ${APP_NAME} on the repositories you choose. On those, the App can read the code and write to every branch your rules leave open. Pulse uses that to add one file on a new branch and open one pull request.`,
    },
    {
      title: 'What Pulse reads and keeps',
      line: 'Pulse reads package.json and a few folder listings to find your framework, and keeps none of it. It stores three numbers from GitHub: the installation, the repository and the pull request.',
    },
    {
      title: 'GitHub is a US company',
      line: 'GitHub, Inc. is in the United States. The patch download gives nobody access to your repository.',
    },
    {
      title: 'Who in your team sees it',
      line: "Teammates who manage integrations see the pull request's link, and with it the repository's name. That includes teammates outside your GitHub organisation.",
    },
  ],
  settingsWay: {
    title: 'Pull request on GitHub',
    line: 'Pulse adds the file below on a new branch of your repository. You review it and merge it.',
    button: 'Open a pull request',
  },

  // ---- the screens' head ----
  head: 'Pull request on GitHub',
  back: 'Add the file yourself',

  // ---- picking the repository (screen 3) ----
  pick: (domain: string) => `Pick the repository that holds ${domain}.`,
  search: 'Search repositories',
  /** R317: the account switcher's name for a screen reader. */
  accounts: 'GitHub accounts',
  private: 'Private',
  archived: 'Archived',
  /** The board's line; R317 for one repository. */
  readOnly: (n: number) =>
    n === 1
      ? '1 more repository is left out because you can read it and not push to it. Ask someone with write access to open the pull request.'
      : `${n} more repositories are left out because you can read them and not push to them. Ask someone with write access to open the pull request.`,
  reach: 'Not here? Change which repositories Pulse can reach',
  /** R316: the board's line said a search finds a repository past the cap; it cannot, the cap is on what is read. */
  cut: 'This list stops at 1,000 repositories. If yours is not here, add the file yourself.',
  /** The board's head; R317 for one repository. */
  readOnlyHead: (n: number, login: string) => (n === 1 ? `Pulse can reach 1 repository of ${login}.` : `Pulse can reach ${n} repositories of ${login}.`),
  readOnlyTitle: (n: number) => (n === 1 ? 'You can read this repository and not push to it' : 'You can read these repositories and push to none of them'),
  readOnlyLine: 'A pull request needs write access to the repository. Ask someone with write access to open it from Pulse, or add the file yourself.',
  /** R317: an account where the person can reach no repository at all. */
  emptyHead: (login: string) => `Pulse can reach no repository of ${login} for you.`,

  // ---- the preview (screen 4) ----
  pickOther: 'Pick another repository',
  /** The board's line ("with a src folder"); R317: without one, and Nuxt's app folder. */
  found: (pkg: string, folder: 'src' | 'app' | null): Words => [
    'Pulse found it in ',
    { code: pkg },
    ...(folder === 'src' ? [', with a ', { code: 'src' }, ' folder.'] : folder === 'app' ? [', with an ', { code: 'app' }, ' folder.'] : ['.']),
  ],
  /** R317: the version could not be read (design section 6: allowed, with a line that states the floor). */
  noVersion: (floor: string) => ` The file needs ${floor} or newer, and Pulse could not read the version.`,
  whichFolder: (domain: string) => `Which folder is ${domain}?`,
  branch: (base: string): Words => ['Pulse adds this one file on a new branch, ', { code: BRANCH }, ', which starts from ', { code: base }, '. Your other files stay as they are.'],
  open: 'Open pull request',
  openNote: 'Nothing is written until you press it.',
  /** R317: the plan changed between the preview and the press (409 plan_changed). */
  changed: 'The repository changed since the preview. Check the file again, then open the pull request.',
  /** The board's title for two folders; R317 for more. */
  chooseTitle: (n: number) => `${countWord(n)} folders in this repository hold a framework Pulse knows`,
  chooseLine: (domain: string) => `Which one is ${domain}?`,

  // ---- the pull request (screen 5) ----
  prOpenTitle: (n: number) => `Pull request #${n} is open`,
  /** The board's line, with the branch the server named (5.6, 5.7). Not drawn while no answer has named one. */
  prOpenLine: (path: string, branch: string): Words => ['It adds ', { code: path }, ' on the branch ', { code: branch }, '.'],
  prView: 'View the pull request on GitHub',
  steps: ['Merge the pull request on GitHub.', 'Deploy the site. Pulse sees the script by itself.'] as const,
  prMergedTitle: (n: number) => `Pull request #${n} is merged`,
  prMergedLine: 'Deploy the site. Pulse sees the first visit by itself.',
  remove: `Pulse does not need ${APP_NAME} for this site any more, so you can remove it on GitHub. A later pull request from Pulse would ask you to install it again.`,
  removeLink: `Remove ${APP_NAME} on GitHub`,
  prClosedTitle: (n: number) => `Pull request #${n} was closed without a merge`,
  prClosedLine: 'Nothing was added to the repository, so the script is not on your site yet.',
  openAnother: 'Open another pull request',
  viewIt: 'View it on GitHub',
  /** R317: GitHub answers 404 for the installation, the repository or the pull request (5.7 gone). */
  prGoneTitle: (n: number) => `Pull request #${n} is out of reach`,
  prGoneLine: 'GitHub no longer lets Pulse see this repository.',

  // ---- the cases that cannot go on (screen 6) ----
  tryAgain: 'Try again',
  startAgain: 'Start again',
  unsupportedTitle: 'Pulse found no framework it has a file for',
  unsupportedLine:
    'Pulse looked for Next.js, Nuxt, SvelteKit, Gatsby, Docusaurus, Remix and React Router in this repository. Every other platform takes the script as a tag.',
  unsupportedAction: 'Show the steps for a tag',
  tooOldTitle: (runs: string) => `This project runs ${runs}`,
  tooOldLine: (floor: string) => `The file needs ${floor} or newer. On an older version the script goes in your layout.`,
  tooOldAction: 'Show the layout steps',
  existsTitle: 'The repository already has this file',
  existsLine: (path: string): Words => [{ code: path }, ' exists, and Pulse only adds new files. Add these lines to it yourself.'],
  existsAction: 'Show the lines to add',
  blockedTitle: "The repository's rules stopped the pull request",
  blockedLine:
    'A rule on this repository refused the new branch or its commit. Pulse left nothing behind. Somebody who manages the rules can allow it, or you can add the file yourself.',
  expiredHead: 'The request has run out.',
  expiredTitle: 'This took longer than 30 minutes',
  expiredLine: 'Pulse keeps a request to GitHub open for 30 minutes. Start again to pick the repository.',
  /**
   * The board named the organisation ("Waiting for an owner of ciphera-net."). The server does not learn which one: a
   * request to an owner comes back with no installation (5.2a step 2). R317: the same lines without the name.
   */
  askedHead: 'Waiting for an owner of the organisation.',
  askedTitle: 'An owner of the organisation must approve the App',
  askedLine: `GitHub sent your request to install ${APP_NAME} to the organisation's owners. Start again here once one of them has approved it.`,
  cancelledHead: 'Nothing was changed.',
  cancelledTitle: 'You cancelled on GitHub',
  cancelledLine: 'Pulse installed nothing and has no access to a repository.',
  noneHead: 'GitHub came back without a repository.',
  noneTitle: `${APP_NAME} is not installed on an account you can reach`,
  noneLine: 'Install it on the account that owns the repository, and choose at least one repository there.',
  noneAction: 'Install it on GitHub',
  noAccessTitle: 'You cannot push to this repository',
  noAccessLine: 'Your access to it changed on GitHub. Ask someone with write access to open the pull request, or pick another repository.',
  githubTitle: 'GitHub is not answering',
  githubLine: 'Pulse could not reach GitHub just now, and nothing was written to the repository. Try again in a minute.',
  pausedHead: 'Paused for now.',
  pausedTitle: 'Pull requests from Pulse are paused',
  pausedLine: 'Pulse has switched this off for a moment. The patch download and the terminal command work as before.',
  noPermissionHead: 'Your role cannot start this.',
  noPermissionTitle: 'Your role cannot connect GitHub',
  noPermissionLine: 'A pull request from Pulse needs the right to manage integrations. An owner or admin of your team has it. You can still add the file yourself.',
  /** R317: the server's own refusals the board did not draw. */
  archivedTitle: 'This repository is archived',
  archivedLine: 'GitHub takes no new branch in an archived repository. Pick another repository, or add the file yourself.',
  emptyTitle: 'This repository has no commit yet',
  emptyLine: 'A pull request needs a branch to start from. Pick another repository, or add the file yourself.',
  branchTakenTitle: 'The branch names Pulse uses are taken',
  branchTakenLine: (): Words => [
    'This repository has branches from ',
    { code: BRANCH },
    ' to ',
    { code: `${BRANCH}-5` },
    ' already. Delete the ones you do not need on GitHub, then try again.',
  ],
  // R321 (option A, design 16c): the server's 502 branch_left.
  branchLeftTitle: 'The new branch changed before the pull request opened',
  branchLeftLine: (branch: string): Words => [
    'Pulse made the branch ',
    { code: branch },
    ' and added its file, then another commit landed on it. Pulse left the branch as it is and opened no pull request. Delete the branch on GitHub if nobody needs it, then try again.',
  ],
  busyTitle: 'Pulse is already opening this pull request',
  busyLine: 'A second press or another tab started it just now. Try again in a moment.',
  pullExistsTitle: 'The new branch already has a pull request',
  pullExistsLine: 'GitHub holds a pull request on it that Pulse did not open, so Pulse left it alone. Close it on GitHub and try again, or add the file yourself.',
  unavailableTitle: 'Pulse could not answer just now',
  unavailableLine: 'Nothing was written to the repository. Try again in a minute.',
  limitedTitle: 'You have reached the limit for now',
  limitedLine: 'Pulse limits how often a pull request can be started. Try again later, or add the file yourself.',

  // ---- Site settings, Connections (R225's row device) ----
  connections: {
    /** The board's line for a section that holds the GitHub row (finding 3), used with the plugin's row too. */
    line: 'What this site is connected to outside Pulse.',
    label: 'GitHub pull request',
    open: 'Open',
    merged: 'Merged',
    closed: 'Closed without a merge',
    gone: 'Out of reach',
    goneLine: 'GitHub no longer lets Pulse see this repository',
    disconnected: 'Disconnected',
    in: (n: number, repo: string | null) => (repo ? `#${n} in ${repo}` : `#${n}`),
    /** The board's tail of the open row; the date as settings write every date ("12 Dec"). */
    openedOn: (date: string) => `opened on ${date}`,
    mergedTail: `you can remove ${APP_NAME} on GitHub now`,
    after: `Pulse does not remove ${APP_NAME} from GitHub. You can remove it there if no other site uses it.`,
    view: 'View on GitHub',
    disconnect: 'Disconnect',
    /** R317: the disconnect's name for a screen reader, its hold dialog, its Undo bar and its failure. */
    disconnectName: 'Disconnect the GitHub pull request',
    dialogTitle: 'Disconnect the GitHub pull request?',
    dialogText: `Pulse stops showing this pull request here. The pull request and its branch stay on GitHub, and ${APP_NAME} stays installed until you remove it there. After 6 seconds this can't be undone.`,
    holdLabel: 'Hold to disconnect',
    done: 'GitHub pull request disconnected',
    failure: "Couldn't disconnect the GitHub pull request. Try again.",
    /** R317: the state could not be read. */
    loadFailed: "Couldn't load this site's GitHub pull request.",
  },

  // ---- the sites page, back from GitHub with no request (screen 9) ----
  sites: {
    installed: { title: `${APP_NAME} is installed on GitHub.`, line: ` To open a pull request, open a site's setup or its settings and choose "Open a pull request".` },
    /** R317: the callback's two other returns to the sites page. */
    expired: { title: "Pulse's request to GitHub has run out.", line: ` To try again, open the site's setup or its settings and choose "Open a pull request".` },
    unavailable: { title: 'Pulse could not finish the request to GitHub.', line: " Try again in a minute from the site's setup or its settings." },
    gotIt: 'Got it',
  },
} as const

/** A count at the start of a sentence: a word up to nine, then figures. */
function countWord(n: number): string {
  const words = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']
  return n >= 0 && n < words.length ? words[n] : String(n)
}

/** The framework a template stands for, by the names the unsupported line uses (Remix and React Router share one). */
export function frameworkName(platform: string, text?: string | null): string {
  switch (platform) {
    case 'nextjs':
      return 'Next.js'
    case 'nuxt':
      return 'Nuxt'
    case 'svelte':
      return 'SvelteKit'
    case 'gatsby':
      return 'Gatsby'
    case 'docusaurus':
      return 'Docusaurus'
    case 'remix':
      // One template for both: the file's own start-up line says which (lib/install-patch.ts, hydrate()).
      return text && text.includes('react-router') ? 'React Router' : 'Remix'
    default:
      return platform
  }
}
