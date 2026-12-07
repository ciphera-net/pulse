/**
 * The Community Edition's replacement for components/PulseOwnTracker.tsx. That component loads Ciphera's own analytics on
 * Pulse Cloud's pages (pulse.ciphera.net counting its own visitors); a Community Edition server is not Ciphera's
 * site and sends Ciphera nothing but its daily check-in (D7), so it loads nothing here.
 */
export default function PulseOwnTracker(): null {
  return null
}
