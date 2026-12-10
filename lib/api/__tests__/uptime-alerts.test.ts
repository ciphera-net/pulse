import { describe, it, expect } from 'vitest'
import { alertAddressRefusal, alertTestLine, alertsOffLine } from '../uptime'

// A check's alerts (phase 7): the addresses each destination takes, said in R47's words before the server has to (its
// own rules: pulse-backend uptime.ValidateAlertAddress), a test's answer line and the switched-off line, as ruled.
describe('alert addresses', () => {
  const SLACK = 'Use a Slack webhook address. It starts with https://hooks.slack.com/.'
  const DISCORD = 'Use a Discord webhook address. It starts with https://discord.com/api/webhooks/.'
  const HTTPS = 'Use an https address.'
  it.each([
    ['slack', ' https://hooks.slack.com/services/T0/B0/xyz ', null],
    ['slack', 'https://hooks.slack.com/', SLACK],
    ['slack', 'https://hooks.slack.com.evil.example/services/x', SLACK],
    ['slack', 'http://hooks.slack.com/services/x', SLACK],
    ['discord', 'https://discord.com/api/webhooks/1/a', null],
    ['discord', 'https://discordapp.com/api/webhooks/1/a', null],
    ['discord', 'https://discord.com/channels/1/2', DISCORD],
    ['webhook', 'https://hooks.example.com/pulse?team=1', null],
    ['webhook', 'https://hooks.example.com:443/x', null],
    ['webhook', 'https://hooks.example.com:8443/x', HTTPS],
    ['webhook', 'http://hooks.example.com/x', HTTPS],
    ['webhook', 'https://user:pass@hooks.example.com/x', HTTPS],
    ['webhook', 'https://hooks.example.com/x#frag', HTTPS],
    ['webhook', 'https://localhost/x', HTTPS],
    ['webhook', '', HTTPS],
  ] as const)('%s %j', (kind, raw, want) => {
    expect(alertAddressRefusal(kind, raw)).toBe(want)
  })
})

describe("the alerts' lines (R47)", () => {
  it("says a test's answer", () => {
    expect(alertTestLine('slack', { reached: true, sent: true, status: 200 })).toBe('Pulse sent it. Slack answered 200.')
    expect(alertTestLine('discord', { reached: true, sent: false, status: 404 })).toBe('Discord did not take it: it answered 404.')
    expect(alertTestLine('webhook', { reached: false, sent: false, status: null })).toBe('Pulse could not reach this address.')
  })
  it('names the destinations switched off, in the popup\'s order', () => {
    expect(alertsOffLine([])).toBeNull()
    expect(alertsOffLine(['slack'])).toBe('Slack alerts are off: the last 20 sends failed. Edit the check to turn them on again.')
    expect(alertsOffLine(['webhook', 'slack', 'discord'])).toBe('Slack, Discord and Webhook alerts are off: the last 20 sends failed. Edit the check to turn them on again.')
  })
})
