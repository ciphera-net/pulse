/**
 * The route handler of a route the Community Edition leaves out (scripts/community-edition.mjs, LEFT_OUT and
 * ROUTE_STAND_INS): in this repository's community build its route.ts loads this file, and every method is not found,
 * as it would be in the CE's own tree, where the route does not exist. Never imported by name.
 */
function notFound(): Response {
  return new Response(null, { status: 404 })
}

export const GET = notFound
export const HEAD = notFound
export const POST = notFound
export const PUT = notFound
export const PATCH = notFound
export const DELETE = notFound
export const OPTIONS = notFound
