// * The Community Edition has none of the paid features' data hooks (uptime monitoring, page speed, CDN monitoring,
// * Search Console and Bing: plan D12). This file replaces lib/swr/dashboard-paid.ts in its build, so
// * lib/swr/dashboard.ts re-exports nothing from here and a reader that still imports one of those hooks fails the
// * community type-check by name.
export {}
