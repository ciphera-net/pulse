import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * The organization wall provisions a first workspace for a sign-in the callback did not (a failed call, a path that
 * skips the callback). Such a sign-up is counted as the callback counts it: signed_up only when the server answered
 * created (lib/welcomeAnalytics.ts), on the line right after the call, before anything that can throw.
 *
 * Source-text, like org-wall-cache-purge.test.ts: rendering AuthProvider needs half the app mocked, and that measures
 * the mocks.
 */
const SRC = readFileSync(join(__dirname, '../context.tsx'), 'utf8')
  .split('\n')
  .map((l) => l.replace(/^\s*\/\/.*$/, '').replace(/\s\/\/.*$/, ''))
  .join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, '')

describe('the organization wall counts a sign-up only when it made the workspace', () => {
  it('sends signed_up, guarded by created, on the line after provisioning', () => {
    const start = SRC.search(/const ensured = await ensureDefaultOrganization\(\)/)
    expect(start).toBeGreaterThan(-1)
    const next = SRC.slice(start).split('\n').slice(1).find((l) => l.trim() !== '')
    expect(next?.trim()).toBe('if (ensured.created) trackSignedUp()')
  })

  it('takes it from the welcome analytics module', () => {
    expect(SRC).toMatch(/import \{ trackSignedUp \} from '@\/lib\/welcomeAnalytics'/)
  })
})
