'use client'

import { SidebarHelpLink } from '@/components/dashboard/SidebarHelpLink'

/**
 * Sidebar-bottom entry to support. Replaces the old Report Issue button, which
 * opened help.ciphera.net/support — a route that has been 404 since the
 * support-widget stack was decommissioned (29-07-2026). /contact is the live,
 * purpose-built support page (sales, technical support, billing, security);
 * a new tab keeps the dashboard state the user is asking about intact.
 *
 * The link itself is drawn by SidebarHelpLink, which the Community Edition's foot
 * draws with its own address.
 */
export function HelpSupportButton({ collapsed }: { collapsed?: boolean }) {
  return <SidebarHelpLink href="/contact" collapsed={collapsed} />
}
