'use client'

/**
 * `/sites/new` in the Community Edition: the new add-site page, always (components/setup-flow/AddSite.tsx). Its
 * onboarding follows the new setup screens (owner, 07-12-2026 ~14:47), so Cloud's classic page and its plan-limit
 * gate are not in this edition (scripts/community-edition.mjs, LEFT_OUT).
 */
import { AddSitePage } from '@/components/setup-flow/AddSite'

export default function NewSitePage() {
  return <AddSitePage />
}
