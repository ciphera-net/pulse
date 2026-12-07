/**
 * Warm up the CDN connection so the LCP hero image (served from cdn.ciphera.net) starts downloading a round-trip
 * earlier. Its own component so the Community Edition, which serves its images itself, replaces it with nothing
 * (community/components/CdnWarmup.tsx).
 */
export default function CdnWarmup() {
  return (
    <>
      <link rel="preconnect" href="https://cdn.ciphera.net" crossOrigin="anonymous" />
      <link rel="dns-prefetch" href="https://cdn.ciphera.net" />
    </>
  )
}
