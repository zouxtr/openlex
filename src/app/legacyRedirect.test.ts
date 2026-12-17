import { describe, expect, it } from 'vitest'
import { legacyRedirectTarget } from './legacyRedirect'

describe('legacy static-host redirect decoding', () => {
  it('ignores normal search queries', () => {
    expect(legacyRedirectTarget({ pathname: '/', search: '', hash: '' })).toBeNull()
    expect(legacyRedirectTarget({ pathname: '/', search: '?q=Haus', hash: '' })).toBeNull()
  })

  it('restores a route, query, hash and root base', () => {
    expect(
      legacyRedirectTarget({
        pathname: '/',
        search: '?/translate/german-english/Haus',
        hash: '',
      }),
    ).toBe('/translate/german-english/Haus')
    expect(
      legacyRedirectTarget({
        pathname: '/',
        search: '?/text/french-german&q=bien%20s%C3%BBr~and~mode=plain',
        hash: '#result',
      }),
    ).toBe('/text/french-german?q=bien%20s%C3%BBr&mode=plain#result')
  })

  it('preserves a project subpath base and trims extra slashes', () => {
    expect(
      legacyRedirectTarget({
        pathname: '/openlex/',
        search: '?///translate/english-spanish/house',
        hash: '',
      }),
    ).toBe('/openlex/translate/english-spanish/house')
    expect(
      legacyRedirectTarget({
        pathname: '/openlex',
        search: '?/',
        hash: '',
      }),
    ).toBe('/openlex')
  })
})
