import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { Own, Said, ownEvent, ownKind, ownWords } from '../own-words'
import { OUTBOUND_KIND, eventPropertyKind, propertyKeysScope } from '../filters'

// What the browser's translator may change on a page and what it may not (lib/own-words).

describe('ownWords', () => {
  it('leaves what the customer named or typed as it is', () => {
    for (const kind of ['page', 'path', 'entry_path', 'exit_path', 'keyword', 'timezone', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'event', 'event_name', 'event_property', 'referrer', eventPropertyKind('signup', 'plan'), OUTBOUND_KIND, propertyKeysScope('signup')]) {
      expect(ownWords(kind, 'bikes'), kind).toBe('no')
    }
  })

  it('lets everything a reader has a word for be translated', () => {
    for (const kind of ['country', 'region', 'city', 'language', 'browser', 'os', 'device', 'screen_resolution', 'channel', '']) {
      expect(ownWords(kind, 'Mobile'), kind).toBeUndefined()
    }
  })

  it('knows our own words where a customer\'s could stand', () => {
    for (const word of ['Direct', 'direct', 'Shared Link', 'Unknown', '', null]) expect(ownWords('referrer', word), String(word)).toBeUndefined()
    // An event Pulse writes by itself is named by us ("Outbound clicks", "Pages not found"), and so are its keys.
    for (const event of ['outbound_link', '404', 'pulse_click', 'pulse_new_kind']) expect(ownWords('event', event), event).toBeUndefined()
    expect(ownWords(propertyKeysScope('outbound_link'), 'url')).toBeUndefined()
    // The row the rest of a list is folded into, and a value that is not there ("(none)"), whatever the list holds.
    for (const kind of ['page', 'event', 'utm_source']) for (const row of ['(other)', '']) expect(ownWords(kind, row), `${kind} ${row}`).toBeUndefined()
    // A campaign may be called anything, "Direct" too.
    expect(ownWords('utm_campaign', 'Direct')).toBe('no')
  })
})

describe('ownEvent and ownKind', () => {
  it('a name given to an event is the customer\'s, also on an event Pulse writes itself', () => {
    expect(ownEvent({ event_name: 'add_to_cart' })).toBe('no')
    expect(ownEvent({ event_name: '404' })).toBeUndefined()
    expect(ownEvent({ event_name: '404', display_name: 'Lost page' })).toBe('no')
    expect(ownEvent({ event_name: '404', display_name: '  ' })).toBeUndefined()
  })

  it('a filter\'s kind is ours unless it names the customer\'s event', () => {
    expect(ownKind('page')).toBeUndefined()
    expect(ownKind(OUTBOUND_KIND)).toBeUndefined()
    expect(ownKind(eventPropertyKind('signup', 'plan'))).toBe('no')
    expect(ownKind(propertyKeysScope('signup'))).toBe('no')
  })
})

describe('Own and Said', () => {
  it('keep a name apart inside a sentence of ours', () => {
    const { container } = render(<p>Who reached <Own>Checkout</Own></p>)
    expect(container.innerHTML).toBe('<p>Who reached <span translate="no">Checkout</span></p>')
  })

  it('draw a sentence from its parts, and none that is not there', () => {
    expect(render(<Said parts={{ before: 'Left for ', own: 'example.com' }} />).container.innerHTML).toBe('Left for <span translate="no">example.com</span>')
    expect(render(<Said parts={{ before: 'Copied 12 characters from the page' }} />).container.innerHTML).toBe('Copied 12 characters from the page')
  })
})
