import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import type { UptimeCheckSeen } from '@/lib/api/uptime'
import { SeenDetails, partsOf, summaryOf, failedNote } from '../Seen'

// What the checker saw on the check that opened an incident (beta uptime-module, phase 2; R17, R23, R24). What this
// pins:
//   - the steps lie end to end on one time axis, in round 9's names, the failed one with what went wrong in its place;
//   - the line under them says how long the request took, or how it ended;
//   - an answer's raw form (status line, headers, body) stays behind "Show the raw answer" until asked for;
//   - when nothing came back there is no toggle: the steps are all there is;
//   - when an answer came back and the runner drew the page, round 7's picture (framed by the address, where and when)
//     stands in the steps' place, and the steps join the raw answer behind its toggle; never a picture without an answer.

const TIMEOUT = 'request failed: Get "https://x.test/": context deadline exceeded'
const REFUSED = 'request failed: dial tcp 203.0.113.7:443: connect: connection refused'

const answered: UptimeCheckSeen = {
  check_id: 'c1',
  steps: [{ step: 'dns', ms: 12 }, { step: 'connect', ms: 28 }, { step: 'tls', ms: 45 }, { step: 'wait', ms: 70 }, { step: 'download', ms: 2 }],
  status_line: 'HTTP/1.1 502 Bad Gateway',
  headers: [['content-type', 'text/html'], ['server', 'nginx']],
  body: '<html><head><title>502 Bad Gateway</title></head></html>',
  body_cut: true,
}
const timedOut: UptimeCheckSeen = {
  check_id: 'c2',
  steps: [{ step: 'dns', ms: 10 }, { step: 'connect', ms: 20 }, { step: 'tls', ms: 40 }, { step: 'wait', ms: 30000, failed: true }],
  status_line: null, headers: null, body: null, body_cut: false,
}

describe('the steps', () => {
  it('lie end to end, each starting where the one before ended', () => {
    const { parts, total } = partsOf(answered, null, 30)
    expect(parts.map((p) => [p.label, p.start, p.ms])).toEqual([
      ['DNS lookup', 0, 12], ['Connecting', 12, 28], ['TLS handshake', 40, 45], ['First byte', 85, 70], ['Download', 155, 2],
    ])
    expect(total).toBe(157)
  })

  it('name what went wrong at the failed step, in round 9\'s words', () => {
    expect(failedNote('wait', TIMEOUT, 30)).toBe('no answer in 30 s')
    expect(failedNote('connect', REFUSED, 30)).toBe('the server refused the connection')
    expect(failedNote('connect', "request refused: the site's domain does not point to a public address on port 80 or 443", 30)).toBe('not a public address')
    expect(failedNote('dns', 'request failed: lookup x.test: no such host', 30)).toBe('the name did not resolve')
    expect(failedNote('tls', 'request failed: x509: certificate has expired', 30)).toBe('the handshake failed')
    expect(failedNote('download', 'request failed: unexpected EOF', 30)).toBe('the answer stopped arriving')
  })

  it('say how the request ended under them', () => {
    const ok = partsOf(answered, null, 30)
    expect(summaryOf(ok.parts, ok.total, null, 30)).toBe('The request took 157 ms from start to end.')
    const late = partsOf(timedOut, TIMEOUT, 30)
    expect(summaryOf(late.parts, late.total, TIMEOUT, 30)).toBe('Pulse stopped waiting after 30 seconds.')
    const refused = partsOf({ steps: [{ step: 'dns', ms: 9 }, { step: 'connect', ms: 3, failed: true }] }, REFUSED, 30)
    expect(summaryOf(refused.parts, refused.total, REFUSED, 30)).toBe('The server refused the connection after 12 ms.')
  })
})

describe('what the checker saw, in the popup', () => {
  it('keeps an answer\'s raw form behind its toggle', () => {
    render(<SeenDetails seen={answered} error="unexpected status code: 502 (expected 200)" timeoutSeconds={30} address="https://x.test/" caption="Geneva, 14:02" />)
    expect(document.querySelectorAll('[data-timing-step]')).toHaveLength(5)
    expect(screen.queryByText('HTTP/1.1 502 Bad Gateway')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Show the raw answer' }))
    expect(screen.getByText('HTTP/1.1 502 Bad Gateway')).toBeTruthy()
    expect(screen.getByText('nginx')).toBeTruthy()
    expect(screen.getByText(/<title>502 Bad Gateway<\/title>/)).toBeTruthy()
    expect(screen.getByText('Pulse keeps the first 2 KB of an answer.')).toBeTruthy()
    // Without a picture the steps stay where they are: never drawn twice.
    expect(document.querySelector('[data-seen-steps]')).toBeNull()
    expect(document.querySelector('[data-seen-picture]')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Hide the raw answer' }))
    expect(screen.queryByText('HTTP/1.1 502 Bad Gateway')).toBeNull()
  })

  it('shows the steps alone when nothing came back, the failed one with its note', () => {
    render(<SeenDetails seen={timedOut} error={TIMEOUT} timeoutSeconds={30} address="https://x.test/" caption="Geneva, 14:02" />)
    expect(screen.queryByRole('button', { name: /raw answer/ })).toBeNull()
    const failed = document.querySelector('[data-timing-failed]')
    expect(failed?.getAttribute('data-timing-step')).toBe('wait')
    expect(failed?.textContent).toContain('no answer in 30 s')
    expect(screen.getByText('Pulse stopped waiting after 30 seconds.')).toBeTruthy()
  })

  // MUST FAIL ON: the steps drawn beside the picture (round 7 puts them behind the toggle); the picture without its
  // frame's address and time; a picture drawn for a check that got no answer.
  it('shows the picture of the page it got in the steps\' place, the steps behind the toggle with the raw answer', () => {
    const pic = 'data:image/webp;base64,UklGRg=='
    render(<SeenDetails seen={{ ...answered, picture: pic, picture_width: 1350, picture_height: 940 }} error="unexpected status code: 502 (expected 200)" timeoutSeconds={30} address="https://x.test/" caption="Geneva, 14:02" />)
    const frame = document.querySelector('[data-seen-picture]')
    expect(frame?.querySelector('figcaption')?.textContent).toBe('https://x.test/Geneva, 14:02')
    expect(frame?.querySelector('img')?.getAttribute('src')).toBe(pic)
    expect(frame?.querySelector('img')?.getAttribute('alt')).toBe('The page the checker got when the incident began')
    expect(document.querySelectorAll('[data-timing-step]')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Show the raw answer' }))
    expect(screen.getByText('HTTP/1.1 502 Bad Gateway')).toBeTruthy()
    expect(document.querySelectorAll('[data-seen-steps] [data-timing-step]')).toHaveLength(5)
  })

  it('draws no picture when nothing came back, whatever was kept', () => {
    render(<SeenDetails seen={{ ...timedOut, picture: 'data:image/webp;base64,UklGRg==' }} error={TIMEOUT} timeoutSeconds={30} address="https://x.test/" caption="Geneva, 14:02" />)
    expect(document.querySelector('[data-seen-picture]')).toBeNull()
    expect(document.querySelectorAll('[data-timing-step]')).toHaveLength(4)
  })
})
