import type { ReactNode } from 'react'

/**
 * The layout of a route the Community Edition leaves out (scripts/community-edition.mjs, ROUTE_STAND_INS): it renders
 * its children, which is the route's not-found page. The route's own layout is never loaded, so nothing it imports
 * reaches the community build.
 */
export default function LeftOutRouteLayout({ children }: { children: ReactNode }) {
  return children
}
