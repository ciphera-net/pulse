import { notFound } from 'next/navigation'

/**
 * The page of a route the Community Edition leaves out (scripts/community-edition.mjs, LEFT_OUT and ROUTE_STAND_INS):
 * in this repository's community build its page loads this file and is not found, as it would be in the CE's own tree,
 * where the route does not exist. Never imported by name.
 */
export default function LeftOutRoutePage(): never {
  notFound()
}
