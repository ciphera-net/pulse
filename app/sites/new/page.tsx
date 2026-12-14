'use client'

/**
 * `/sites/new`: adding a site. Pulse looks at the address before anything is added (components/setup-flow/AddSite.tsx:
 * part 5, R56, R61, R65, R78).
 */
import { AddSitePage } from '@/components/setup-flow/AddSite'

export default function NewSitePage() {
  return <AddSitePage />
}
