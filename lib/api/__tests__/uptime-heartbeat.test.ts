import { describe, it, expect, vi } from 'vitest'
import { API_URL } from '../client'
import { heartbeatAddress, newHeartbeatToken } from '../uptime'

// A heartbeat's token and the address its job calls (beta uptime-module, phase 3). What this pins:
//   - the token is 128 random bits from the browser's own generator, as the 32 lower-case hex characters the server
//     takes, each byte as two characters (a small byte keeps its leading zero);
//   - the address is the API's root, where the ping route is (the same root apiRequest puts /api/v1 after), never its
//     /api/v1.

describe('a heartbeat\'s token and address', () => {
  it('makes 32 lower-case hex characters from 16 random bytes, a new one each time', () => {
    const spy = vi.spyOn(crypto, 'getRandomValues')
    const a = newHeartbeatToken()
    const b = newHeartbeatToken()
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(b).toMatch(/^[0-9a-f]{32}$/)
    expect(a).not.toBe(b)
    expect(spy).toHaveBeenCalledTimes(2)
    expect((spy.mock.calls[0][0] as Uint8Array).length).toBe(16)
    spy.mockRestore()
  })

  it('writes a small byte with its leading zero', () => {
    const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementation(<T extends ArrayBufferView | null>(arr: T): T => {
      ;(arr as unknown as Uint8Array).fill(10)
      return arr
    })
    expect(newHeartbeatToken()).toBe('0a'.repeat(16))
    spy.mockRestore()
  })

  it('is the API\'s root, not its /api/v1', () => {
    const token = '0123456789abcdef0123456789abcdef'
    expect(heartbeatAddress(token)).toBe(`${API_URL.replace(/\/+$/, '')}/heartbeat/${token}`)
    expect(heartbeatAddress(token)).not.toContain('/api/v1')
  })
})
