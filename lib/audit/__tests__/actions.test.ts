import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { AUDIT_ACTIONS, ACTION_LABELS, actionLabelFor, actionTone, humanizeAction } from '@/lib/audit/actions'

// Strips `//` and `/* */` comments so the source-text check below pins the
// actual labels, not the WHY-comments beside them (same device as
// WorkspaceAuditTab's own guard, components/settings/unified/tabs/__tests__/WorkspaceAuditTab.test.tsx).
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
}

const SOURCE_PATH = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'actions.ts')

// PULSE-73: ACTION_LABELS closes with `satisfies Record<AuditAction, string>`,
// which is a build-time guarantee. This is its run-time twin, so a future
// action added to AUDIT_ACTIONS without a label still fails a test under a
// runner that does not type-check, the same discipline the notification icon
// map's test had (PULSE-72; both went with the in-app inbox on 20-10-2026).
describe('AUDIT_ACTIONS / ACTION_LABELS coverage (PULSE-73)', () => {
  it('every declared action has a non-empty label', () => {
    for (const action of AUDIT_ACTIONS) {
      expect(ACTION_LABELS[action], `${action} has no label`).toBeTruthy()
    }
  })

  it('carries every action pulse-backend writes today and every history-only action production still stores', () => {
    // Written today (55): the 41 from before PULSE-92 Phase 5, plus its six
    // team-write actions (invite_link_created, invite_link_revoked,
    // member_left, onboarding_completed, org_created, org_renamed), plus
    // site_exported (PULSE-132, one row per export download), plus the four
    // report actions (PULSE-133/134), plus
    // org_beta_features_changed (PUL-40, one row per switch of Settings → Beta), plus
    // site_analyst_memories_changed (14-11-2026, Analyst's memories turned on or off), plus
    // saved_filter_created and saved_filter_deleted (16-11-2026, saved filters).
    const writtenToday = [
      'admin_offer_made', 'admin_offer_withdrawn',
      'admin_plan_granted', 'admin_refund_failed', 'admin_refund_issued', 'admin_verdict_revoked',
      'billing_checkout_started', 'billing_pay_now_started', 'billing_payment_method_update_started', 'billing_refund_failed',
      'bunny_connected', 'bunny_disconnected',
      'funnel_created', 'funnel_updated', 'funnel_deleted',
      'github_connected', 'github_disconnected', 'github_pull_request_opened',
      'goal_created', 'goal_updated', 'goal_deleted',
      'gsc_connected', 'gsc_disconnected',
      'invite_link_created', 'invite_link_revoked',
      'mcp_connection_created', 'mcp_connection_revoked',
      'member_added', 'member_left', 'member_removed', 'member_role_changed',
      'onboarding_completed', 'org_beta_features_changed', 'org_created', 'org_deleted', 'org_renamed',
      'org.broadcast_sent', 'org.user_notified',
      'oss_application_claimed', 'oss_application_decided', 'oss_application_link_resent',
      'ownership_transferred',
      'report_created', 'report_revoked', 'report_schedule_created', 'report_schedule_stopped',
      'saved_filter_created', 'saved_filter_deleted',
      'site_analyst_memories_changed', 'site_created', 'site_exported', 'site_identity_window_changed', 'site_permanently_deleted',
      'site_restored', 'site_script_features_changed',
      'site_soft_deleted', 'site_timezone_changed', 'site_visitor_views_disabled', 'site_visitor_views_enabled',
      'subscription_cancel_at_period_end', 'subscription_canceled_immediate', 'subscription_plan_changed',
      'subscription_resumed',
      'wordpress_connected', 'wordpress_disconnected',
    ]
    // 60 since 02-12-2026: the two offer actions (admin_offer_made, admin_offer_withdrawn). 59 since 05-12-2026:
    // site_privacy_signals_changed moved to history when the Do Not Track / GPC toggles were removed. 60 again with
    // billing_pay_now_started (Pay now on Billing, beta billing-pay-now). 62 with pulse-backend's WordPress
    // connection (one row when a site's plugin connection is made, one when it ends). 65 with the GitHub App
    // connection's three (13-12-2026): an account linked, a pull request opened, a site's link ended.
    expect(writtenToday).toHaveLength(65)
    // History only (10): no code writes these any more, but production still
    // holds rows carrying them.
    const historyOnly = [
      'site_privacy_signals_changed',
      'site_deleted', 'subscription_created', 'billing_portal_accessed', 'subscription_updated',
      'embedded_checkout_completed', 'notification_settings_updated', 'subscription_canceled',
      'payment_method_update_started', 'invoice_payment_succeeded',
    ]
    expect(historyOnly).toHaveLength(10)
    expect(new Set(AUDIT_ACTIONS)).toEqual(new Set([...writtenToday, ...historyOnly]))
  })

  it('drops the 4 labels nothing writes or stores', () => {
    for (const retired of ['site_updated', 'member_invited', 'org_updated', 'subscription_cancelled']) {
      expect(AUDIT_ACTIONS as readonly string[]).not.toContain(retired)
    }
  })
})

describe('actionLabelFor', () => {
  it('org_deleted: "Deleted team" for a team, "Deleted all data" alone', () => {
    expect(actionLabelFor('org_deleted', false)).toBe('Deleted team')
    expect(actionLabelFor('org_deleted', true)).toBe('Deleted all data')
  })

  // PULSE-92 Phase 5: the other two labels that name a team someone alone
  // does not have.
  it('org_created: "Created team" for a team, "Set up Pulse" alone', () => {
    expect(actionLabelFor('org_created', false)).toBe('Created team')
    expect(actionLabelFor('org_created', true)).toBe('Set up Pulse')
  })

  it('org_renamed: "Renamed team" for a team, "Changed name" alone', () => {
    expect(actionLabelFor('org_renamed', false)).toBe('Renamed team')
    expect(actionLabelFor('org_renamed', true)).toBe('Changed name')
  })

  // member_left can never actually happen to someone alone (leaving needs a
  // second member who never existed), but WorkspaceAuditTab's filter
  // dropdown lists every action regardless, so "team" still has to go.
  it('member_left: "Left team" for a team, "Left" alone', () => {
    expect(actionLabelFor('member_left', false)).toBe('Left team')
    expect(actionLabelFor('member_left', true)).toBe('Left')
  })

  it('the alone override applies to nothing else', () => {
    expect(actionLabelFor('site_created', true)).toBe('Created site')
    expect(actionLabelFor('invite_link_created', true)).toBe('Created invite link')
  })

  // Pay now on Billing: one row per press that charged the saved payment method or opened
  // Mollie's checkout. Neutral: paying is not a removal.
  it('billing_pay_now_started: "Started payment of open amount", beside its billing neighbours, and neutral', () => {
    expect(actionLabelFor('billing_pay_now_started', false)).toBe('Started payment of open amount')
    expect(actionLabelFor('billing_pay_now_started', true)).toBe('Started payment of open amount')
    expect(actionTone('billing_pay_now_started')).toBe('neutral')
  })

  // PULSE-132: one row per download from Settings → Export. The same words
  // for a team and alone: an export names no team.
  it('site_exported: "Exported data", alone or not, and neutral', () => {
    expect(actionLabelFor('site_exported', false)).toBe('Exported data')
    expect(actionLabelFor('site_exported', true)).toBe('Exported data')
    expect(actionTone('site_exported')).toBe('neutral')
  })

  // PULSE-133/134: the member's own words from Settings → Export. A deleted
  // report reads as a removal (coral); the rest are neutral.
  it('labels the four report actions, and marks only the deletion', () => {
    expect(actionLabelFor('report_created', false)).toBe('Created report')
    expect(actionLabelFor('report_revoked', true)).toBe('Deleted report')
    expect(actionLabelFor('report_schedule_created', false)).toBe('Scheduled report emails')
    expect(actionLabelFor('report_schedule_stopped', false)).toBe('Stopped report emails')
    expect(actionTone('report_revoked')).toBe('danger')
    expect(actionTone('report_created')).toBe('neutral')
    expect(actionTone('report_schedule_created')).toBe('neutral')
    expect(actionTone('report_schedule_stopped')).toBe('neutral')
  })

  it('site_analyst_memories_changed: labelled and neutral', () => {
    expect(actionLabelFor('site_analyst_memories_changed', false)).toBe('Turned Analyst memories on or off')
    expect(actionLabelFor('site_analyst_memories_changed', true)).toBe('Turned Analyst memories on or off')
    expect(actionTone('site_analyst_memories_changed')).toBe('neutral')
  })

  // PULSE-164: one row per save of the Do Not Track / GPC toggles, which were removed on 05-12-2026. The rows written
  // before then still render with this label. Neutral: turning a privacy signal on or off is neither a removal nor a
  // creation.
  it('site_privacy_signals_changed: labelled and neutral', () => {
    expect(actionLabelFor('site_privacy_signals_changed', false)).toBe('Changed Do Not Track or Global Privacy Control')
    expect(actionLabelFor('site_privacy_signals_changed', true)).toBe('Changed Do Not Track or Global Privacy Control')
    expect(actionTone('site_privacy_signals_changed')).toBe('neutral')
  })

  it('falls back to a humanised label for an action neither list knows yet', () => {
    expect(actionLabelFor('quarantine_rule_created', false)).toBe(humanizeAction('quarantine_rule_created'))
    expect(actionLabelFor('quarantine_rule_created', false)).toBe('Quarantine rule created')
  })
})

describe('actionTone (PULSE-73)', () => {
  it('flags the two actions the old suffix regex missed', () => {
    // The regex this replaced anchored to the end of the string
    // (/(deleted|removed|disconnected|cancelled)$/), so mcp_connection_revoked
    // (no "revoked" in the old set at all) and subscription_canceled_immediate
    // (the marker mid-string, not at the end) both read as neutral.
    expect(actionTone('mcp_connection_revoked')).toBe('danger')
    expect(actionTone('subscription_canceled_immediate')).toBe('danger')
  })

  it('still flags what the old suffix regex already caught', () => {
    expect(actionTone('site_soft_deleted')).toBe('danger')
    expect(actionTone('member_removed')).toBe('danger')
    expect(actionTone('bunny_disconnected')).toBe('danger')
    expect(actionTone('org_deleted')).toBe('danger')
  })

  it('flags a failed refund, but not a refund on its own or a failure on its own', () => {
    expect(actionTone('admin_refund_failed')).toBe('danger')
    expect(actionTone('billing_refund_failed')).toBe('danger')
    expect(actionTone('admin_refund_issued')).toBe('neutral')
  })

  it('never flags a creation or a connection as danger', () => {
    expect(actionTone('site_created')).toBe('neutral')
    expect(actionTone('mcp_connection_created')).toBe('neutral')
    expect(actionTone('bunny_connected')).toBe('neutral')
  })

  it('leaves a scheduled (not yet effective) cancellation neutral', () => {
    expect(actionTone('subscription_cancel_at_period_end')).toBe('neutral')
  })

  // PULSE-92 Phase 5, design §12 ruling: member_left reads neutral (leaving is
  // not a danger word); invite_link_revoked is coral by the existing
  // "revoked" rule, same as any other revocation.
  it('reads a member leaving as neutral, not a danger word', () => {
    expect(actionTone('member_left')).toBe('neutral')
  })

  it('flags a revoked invite link by the existing "revoked" rule', () => {
    expect(actionTone('invite_link_revoked')).toBe('danger')
  })

  it('never flags creating a team, renaming it, an invite link, or finishing setup', () => {
    expect(actionTone('org_created')).toBe('neutral')
    expect(actionTone('org_renamed')).toBe('neutral')
    expect(actionTone('invite_link_created')).toBe('neutral')
    expect(actionTone('onboarding_completed')).toBe('neutral')
  })
})

it('never uses an em dash or en dash in its labels, comments included', () => {
  const stripped = stripComments(readFileSync(SOURCE_PATH, 'utf8'))
  expect(stripped).not.toMatch(/[—–]/)
})

// The words chosen on 26-09-2026 (PULSE-73 rulings 7 and 8), pinned
// exactly: the coverage test above only proves a label exists, so without this
// a later edit could put "(admin)" back, which reads as the team's own admin
// role, and every other test would stay green.
describe('owner-ruled labels (PULSE-73)', () => {
  it('marks every row done by Ciphera staff with "(by Ciphera)"', () => {
    expect({
      admin_plan_granted: ACTION_LABELS.admin_plan_granted,
      admin_refund_issued: ACTION_LABELS.admin_refund_issued,
      admin_refund_failed: ACTION_LABELS.admin_refund_failed,
      admin_verdict_revoked: ACTION_LABELS.admin_verdict_revoked,
      'org.broadcast_sent': ACTION_LABELS['org.broadcast_sent'],
      'org.user_notified': ACTION_LABELS['org.user_notified'],
      oss_application_decided: ACTION_LABELS.oss_application_decided,
      oss_application_link_resent: ACTION_LABELS.oss_application_link_resent,
    }).toEqual({
      admin_plan_granted: 'Granted plan (by Ciphera)',
      admin_refund_issued: 'Issued refund (by Ciphera)',
      admin_refund_failed: 'Refund failed (by Ciphera)',
      admin_verdict_revoked: 'Reversed traffic verdict (by Ciphera)',
      'org.broadcast_sent': 'Sent announcement (by Ciphera)',
      'org.user_notified': 'Sent message (by Ciphera)',
      oss_application_decided: 'Decided open source application (by Ciphera)',
      oss_application_link_resent: 'Resent open source claim link (by Ciphera)',
    })
    for (const label of Object.values(ACTION_LABELS)) {
      expect(label, 'the operator marker is "(by Ciphera)", never "(admin)"').not.toMatch(/\(admin\)/i)
    }
  })

  it('names an MCP connection as an AI assistant', () => {
    expect(ACTION_LABELS.mcp_connection_created).toBe('Connected AI assistant')
    expect(ACTION_LABELS.mcp_connection_revoked).toBe('Disconnected AI assistant')
  })
})

// The two offer rows (02-12-2026) follow the PULSE-73 rule for every row done by Ciphera staff:
// verb first, and "(by Ciphera)".
describe('offer labels', () => {
  it('reads as the other rows done by Ciphera staff', () => {
    expect(ACTION_LABELS.admin_offer_made).toBe('Made offer (by Ciphera)')
    expect(ACTION_LABELS.admin_offer_withdrawn).toBe('Withdrew offer (by Ciphera)')
  })
})
