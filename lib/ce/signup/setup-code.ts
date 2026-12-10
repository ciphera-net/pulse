/**
 * The setup code (security review F1; the server's internal/ceauth/setupcode.go). A new server's name is public once
 * its HTTPS certificate is issued, so only the address setup.sh prints, <PUBLIC_URL>/login?code=<code>, can create
 * the first account, which becomes the server's admin (owner rulings, 08-12-2026: the address is the first run's own
 * page, and there is no /setup address). The first run reads the code from that address and sends it back in
 * SETUP_CODE_HEADER with each of its calls: the setup status, the site look-up and its picture, and the setup itself.
 * The code stays in the address only: a reload keeps it, and leaving the page drops it.
 */

export const SETUP_CODE_HEADER = 'X-Pulse-Setup-Code'

/** A code as the server takes it: 16 to 128 letters, digits, - and _. Anything else is no code at all. */
const CODE = /^[A-Za-z0-9_-]{16,128}$/

/** The setup code in the address's `code`, or null when there is none worth sending. */
export function setupCodeFrom(params: { get(name: string): string | null }): string | null {
  const code = params.get('code')?.trim() ?? ''
  return CODE.test(code) ? code : null
}

/** The header that carries the code, or no header. */
export function setupCodeHeaders(code: string | null | undefined): Record<string, string> {
  return code ? { [SETUP_CODE_HEADER]: code } : {}
}
