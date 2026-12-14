// The return from Mollie (copy deck §10.8.8): the page asks the server until it knows what became of the payment method
// update, and says only that. A fake clock that the fake sleep moves forward, so a minute of asking runs at once.
import { describe, it, expect, vi } from 'vitest'
import type { PaymentMethodUpdateState } from '@/lib/api/billing'
import { checkPaymentMethodUpdate, CHECK_TIMING, RETURN_WORDS, updatedReturn } from '../paymentMethodReturn'

function harness(answers: (PaymentMethodUpdateState | Error | string)[]) {
  let t = 0
  const reads: number[] = []
  const controller = new AbortController()
  const onSlow = vi.fn()
  const read = vi.fn(async () => {
    reads.push(t)
    const next = answers.length > 1 ? answers.shift()! : answers[0]
    if (next instanceof Error) throw next
    return next as PaymentMethodUpdateState
  })
  const run = () =>
    checkPaymentMethodUpdate(read, {
      signal: controller.signal,
      onSlow,
      now: () => t,
      sleep: async (ms) => {
        t += ms
      },
    })
  return { run, read, reads, onSlow, controller }
}

describe('checkPaymentMethodUpdate', () => {
  it.each(['updated', 'failed', 'none'] as const)('a first answer of %s is the answer, asked once, with nothing said early', async (state) => {
    const h = harness([state])
    expect(await h.run()).toBe(state)
    expect(h.read).toHaveBeenCalledTimes(1)
    expect(h.onSlow).not.toHaveBeenCalled()
  })

  it('keeps asking while the server says pending, every 2 s, and says once, at 4 s, that it is not confirmed yet', async () => {
    const h = harness(['pending', 'pending', 'pending', 'pending', 'updated'])
    expect(await h.run()).toBe('updated')
    expect(h.reads).toEqual([0, 2_000, 4_000, 6_000, 8_000])
    expect(h.onSlow).toHaveBeenCalledTimes(1)
    expect(h.onSlow).toHaveBeenCalledWith('pending')
  })

  it('answers quickly enough and nothing is said early', async () => {
    const h = harness(['pending', 'updated'])
    expect(await h.run()).toBe('updated')
    expect(h.onSlow).not.toHaveBeenCalled()
  })

  it('a read that fails, or answers something else, is a failed read: asked again, and said as such at 4 s', async () => {
    const h = harness([new Error('502'), 'nonsense', new Error('502'), 'failed'])
    expect(await h.run()).toBe('failed')
    expect(h.read).toHaveBeenCalledTimes(4)
    expect(h.onSlow).toHaveBeenCalledWith('error')
  })

  it('stops asking after a minute without a definite answer, unresolved, having said so once', async () => {
    const h = harness(['pending'])
    expect(await h.run()).toBe('unresolved')
    expect(h.reads.at(-1)).toBe(CHECK_TIMING.giveUpAfterMs)
    expect(h.read).toHaveBeenCalledTimes(CHECK_TIMING.giveUpAfterMs / CHECK_TIMING.intervalMs + 1)
    expect(h.onSlow).toHaveBeenCalledTimes(1)
  })

  it('says nothing once the page is gone: an abort during a read or between reads ends it with null', async () => {
    let release: (s: PaymentMethodUpdateState) => void = () => {}
    const controller = new AbortController()
    const onSlow = vi.fn()
    const pending = checkPaymentMethodUpdate(() => new Promise((resolve) => (release = resolve)), { signal: controller.signal, onSlow })
    controller.abort()
    release('updated')
    expect(await pending).toBeNull()

    const h = harness(['pending'])
    const result = checkPaymentMethodUpdate(h.read, {
      signal: h.controller.signal,
      onSlow: h.onSlow,
      now: () => 0,
      sleep: async () => {
        h.controller.abort()
      },
    })
    expect(await result).toBeNull()
    expect(h.read).toHaveBeenCalledTimes(1)
    expect(onSlow).not.toHaveBeenCalled()
  })

  it('the words follow the copy deck: no dash, no ellipsis, no filler, and each error says what to do', () => {
    for (const words of Object.values(RETURN_WORDS)) {
      expect(words).not.toMatch(/[—–]|\.\.\.|…|\b(please|simply|just|easily)\b/i)
    }
    expect(RETURN_WORDS.updated).toBe('Payment method updated')
    expect(RETURN_WORDS.cancelled).toBe('Payment method not changed.')
    for (const words of [RETURN_WORDS.failed, RETURN_WORDS.notConfirmed, RETURN_WORDS.couldntCheck]) {
      expect(words).toMatch(/(Try again|check again)\.$/)
    }
  })
})

describe('updatedReturn: what the page says once the server answers updated', () => {
  it('the plan restored with the payment: the plan is active again, as a success', () => {
    expect(updatedReturn('plan_restored')).toEqual({ words: 'Payment received. Your plan is active again.', tone: 'success' })
  })

  it('paid with nothing restored: says so and that it is being checked, never as a success', () => {
    expect(updatedReturn('paid_not_restored')).toEqual({
      words: 'Payment received, but your plan could not be restored. We are checking it and will email you.',
      tone: 'info',
    })
  })

  it('a plain change, no outcome (an older server) or one this build does not know: today\'s line, no claim about the plan', () => {
    for (const outcome of ['method_updated', undefined, null, 'plan_restored_later', 42]) {
      expect(updatedReturn(outcome)).toEqual({ words: 'Payment method updated', tone: 'success' })
    }
  })
})
