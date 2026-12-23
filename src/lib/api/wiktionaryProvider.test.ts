import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { WiktionaryProvider } from './wiktionary'
import { ConcurrencyLimiter } from './concurrency'
import {
  closeOpenLexDatabase,
  deleteOpenLexDatabase,
} from '../db/database'

const FIXED_NOW = Date.UTC(2026, 11, 17, 0, 0, 0)
const DAY_MS = 24 * 60 * 60 * 1000

function loadFixture(name: string): unknown {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), 'src/tests/fixtures/wiktionary', name), 'utf8'),
  ) as unknown
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function asFetch(
  mock: ReturnType<typeof vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>>,
): typeof fetch {
  return mock as unknown as typeof fetch
}

describe('WiktionaryProvider', () => {
  beforeEach(async () => {
    vi.unstubAllGlobals()
    await deleteOpenLexDatabase()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('fetches a real entry shape, validates it and reuses the normalized cache', async () => {
    const payload = loadFixture('parse-gehen.json')
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse(payload))
    let now = FIXED_NOW
    const provider = new WiktionaryProvider({
      fetchImpl: asFetch(mock),
      limiter: new ConcurrencyLimiter(2),
      now: () => now,
    })

    const entry = await provider.getEntry('  gehen  ', 'de')
    expect(entry.title).toBe('gehen')
    expect(entry.language).toBe('de')
    expect(entry.partsOfSpeech.find((part) => part.name === 'Verb')?.senses.length).toBeGreaterThan(
      0,
    )
    expect(entry.source.retrievedAt).toBe(new Date(FIXED_NOW).toISOString())
    expect(mock).toHaveBeenCalledTimes(1)

    const [input, init] = mock.mock.calls[0]!
    const url = new URL(String(input))
    expect(`${url.origin}${url.pathname}`).toBe('https://en.wiktionary.org/w/api.php')
    expect(url.searchParams.get('action')).toBe('parse')
    expect(url.searchParams.get('page')).toBe('gehen')
    expect(url.searchParams.get('prop')).toBe('text|revid')
    expect(url.searchParams.get('format')).toBe('json')
    expect(url.searchParams.get('origin')).toBe('*')
    expect(url.searchParams.get('redirects')).toBe('1')
    expect(init?.headers).toEqual({ Accept: 'application/json' })
    expect(init?.signal).toBeInstanceOf(AbortSignal)

    const cached = await provider.getEntry('gehen', 'de')
    expect(cached).toEqual(entry)
    expect(mock).toHaveBeenCalledTimes(1)

    now += 8 * DAY_MS
    const refreshed = await provider.getEntry('gehen', 'de')
    expect(refreshed.title).toBe('gehen')
    expect(refreshed.source.retrievedAt).toBe(new Date(now).toISOString())
    expect(mock).toHaveBeenCalledTimes(2)
  })

  it('coalesces concurrent cache-miss reads into one request', async () => {
    const payload = loadFixture('parse-gehen.json')
    let resolveResponse!: (response: Response) => void
    const gate = new Promise<Response>((resolve) => {
      resolveResponse = resolve
    })
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() => gate)
    const provider = new WiktionaryProvider({
      fetchImpl: asFetch(mock),
      limiter: new ConcurrencyLimiter(2),
      now: () => FIXED_NOW,
    })

    const first = provider.getEntry('gehen', 'de')
    const second = provider.getEntry('gehen', 'de')
    await vi.waitFor(() => {
      expect(mock).toHaveBeenCalledTimes(1)
    })

    resolveResponse(jsonResponse(payload))
    const [firstEntry, secondEntry] = await Promise.all([first, second])
    expect(firstEntry).toEqual(secondEntry)
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('returns cached or fresh suggestions from the matching Wiktionary edition', async () => {
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse(['Hau', ['Haus', 'haus', 'haust', 'extra'], ['', '', '', ''], []]))
    const provider = new WiktionaryProvider({
      fetchImpl: asFetch(mock),
      limiter: new ConcurrencyLimiter(2),
      suggestionsLimit: 2,
      now: () => FIXED_NOW,
    })

    await expect(provider.getSuggestions('  Hau  ', 'de')).resolves.toEqual(['Haus', 'haus'])
    const [input] = mock.mock.calls[0]!
    const url = new URL(String(input))
    expect(url.hostname).toBe('de.wiktionary.org')
    expect(url.pathname).toBe('/w/api.php')
    expect(url.searchParams.get('action')).toBe('opensearch')
    expect(url.searchParams.get('search')).toBe('Hau')
    expect(url.searchParams.get('limit')).toBe('2')
    expect(url.searchParams.get('namespace')).toBe('0')
    expect(url.searchParams.get('format')).toBe('json')
    expect(url.searchParams.get('origin')).toBe('*')

    await expect(provider.getSuggestions('Hau', 'de')).resolves.toEqual(['Haus', 'haus'])
    expect(mock).toHaveBeenCalledTimes(1)
    await expect(provider.getSuggestions('   ', 'de')).resolves.toEqual([])
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('does not cache malformed suggestion or missing-page responses', async () => {
    const malformed = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse({ unexpected: true }))
    const malformedProvider = new WiktionaryProvider({
      fetchImpl: asFetch(malformed),
      now: () => FIXED_NOW,
    })
    await expect(malformedProvider.getSuggestions('Hau', 'de')).rejects.toMatchObject({
      kind: 'invalid-response',
    })
    await expect(malformedProvider.getSuggestions('Hau', 'de')).rejects.toMatchObject({
      kind: 'invalid-response',
    })
    expect(malformed).toHaveBeenCalledTimes(2)

    const missing = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse({
        error: { code: 'missingtitle', info: 'The page does not exist.' },
      }),
    )
    const missingProvider = new WiktionaryProvider({
      fetchImpl: asFetch(missing),
      now: () => FIXED_NOW,
    })
    await expect(missingProvider.getEntry('DefinitelyMissing', 'de')).rejects.toMatchObject({
      kind: 'not-found',
      code: 'missingtitle',
    })
    await expect(missingProvider.getEntry('DefinitelyMissing', 'de')).rejects.toMatchObject({
      kind: 'not-found',
    })
    expect(missing).toHaveBeenCalledTimes(2)
  })

  it('returns inflections through getConjugation and validates request inputs before fetching', async () => {
    const payload = loadFixture('parse-gehen.json')
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse(payload))
    const provider = new WiktionaryProvider({
      fetchImpl: asFetch(mock),
      now: () => FIXED_NOW,
    })

    const inflections = await provider.getConjugation('gehen', 'de')
    expect(inflections).toHaveLength(1)
    expect(inflections[0]?.tables[0]?.rows.length).toBeGreaterThan(0)
    await provider.getConjugation('gehen', 'de')
    expect(mock).toHaveBeenCalledTimes(1)

    await expect(provider.getEntry('   ', 'de')).rejects.toMatchObject({
      kind: 'invalid-request',
      code: 'empty-term',
    })
    await expect(provider.getEntry('x'.repeat(201), 'de')).rejects.toMatchObject({
      kind: 'invalid-request',
      code: 'term-too-long',
    })
    await expect(provider.getEntry('gehen', 'xx' as never)).rejects.toMatchObject({
      kind: 'invalid-request',
    })
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('fetches and merges an English translations subpage before caching the entry', async () => {
    const main = loadFixture('parse-house-english-section.json')
    const translations = loadFixture('parse-house-translations.json')
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async (input) => {
      const page = new URL(String(input)).searchParams.get('page')
      if (page === 'house/translations') return jsonResponse(translations)
      return jsonResponse(main)
    })
    const provider = new WiktionaryProvider({
      fetchImpl: asFetch(mock),
      now: () => FIXED_NOW,
    })

    const entry = await provider.getEntry('house', 'en')
    expect(entry.title).toBe('house')
    expect(entry.translationSubpage).toBe('house/translations')
    expect(mock).toHaveBeenCalledTimes(2)
    const pages = mock.mock.calls.map(
      (call) => new URL(String(call[0])).searchParams.get('page'),
    )
    expect(pages).toEqual(['house', 'house/translations'])

    const noun = entry.partsOfSpeech.find(
      (part) =>
        part.name === 'Noun' &&
        part.senses.some((sense) => sense.definition.includes('abode of human beings')),
    )
    const humanAbode = noun?.translationGroups.find(
      (group) => group.gloss === 'human abode',
    )
    expect(
      humanAbode?.translations.find((translation) => translation.language === 'de')?.terms,
    ).toEqual(['Haus'])

    const cached = await provider.getEntry('house', 'en')
    expect(cached).toEqual(entry)
    expect(mock).toHaveBeenCalledTimes(2)
  })

  it('keeps the main entry when an English translations subpage is missing', async () => {
    const main = loadFixture('parse-house-english-section.json')
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async (input) => {
      const page = new URL(String(input)).searchParams.get('page')
      if (page === 'house/translations') {
        return jsonResponse({ error: { code: 'missingtitle', info: 'missing' } })
      }
      return jsonResponse(main)
    })
    const provider = new WiktionaryProvider({
      fetchImpl: asFetch(mock),
      now: () => FIXED_NOW,
    })
    const entry = await provider.getEntry('house', 'en')
    expect(entry.title).toBe('house')
    expect(entry.translationSubpage).toBe('house/translations')
    const noun = entry.partsOfSpeech.find((part) => part.name === 'Noun')
    expect(noun?.translationGroups).toEqual([])
    expect(mock).toHaveBeenCalledTimes(2)
  })

  it('fetches nearby titles from the matching Wiktionary edition with caching and filtering', async () => {
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse({
        query: {
          allpages: [
            { title: 'gehen' },
            { title: 'gehend' },
            { title: 'gehend' },
            { title: 'Geest' },
            { title: 'gegen' },
            { title: 'gegenüber' },
            { title: 'gehaben' },
          ],
        },
      }),
    )
    const provider = new WiktionaryProvider({
      fetchImpl: asFetch(mock),
      nearbyLimit: 3,
      now: () => FIXED_NOW,
    })

    await expect(provider.getNearbyTitles('  gehen  ', 'de')).resolves.toEqual([
      'gehend',
      'Geest',
      'gegen',
    ])
    const [input] = mock.mock.calls[0]!
    const url = new URL(String(input))
    expect(url.hostname).toBe('de.wiktionary.org')
    expect(url.pathname).toBe('/w/api.php')
    expect(url.searchParams.get('action')).toBe('query')
    expect(url.searchParams.get('list')).toBe('allpages')
    expect(url.searchParams.get('apfrom')).toBe('gehen')
    expect(url.searchParams.get('aplimit')).toBe('4')
    expect(url.searchParams.get('apnamespace')).toBe('0')
    expect(url.searchParams.get('format')).toBe('json')
    expect(url.searchParams.get('origin')).toBe('*')

    await expect(provider.getNearbyTitles('gehen', 'de')).resolves.toEqual([
      'gehend',
      'Geest',
      'gegen',
    ])
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('returns no nearby titles when the language edition does not provide them', async () => {
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse({ query: {} }))
    const provider = new WiktionaryProvider({
      fetchImpl: asFetch(mock),
      now: () => FIXED_NOW,
    })

    await expect(provider.getNearbyTitles('gehen', 'de')).resolves.toEqual([])
    await expect(provider.getNearbyTitles('gehen', 'de')).resolves.toEqual([])
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('still returns live data when IndexedDB is unavailable', async () => {
    const payload = loadFixture('parse-gehen.json')
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse(payload))
    vi.stubGlobal('indexedDB', undefined)
    const provider = new WiktionaryProvider({
      fetchImpl: asFetch(mock),
      now: () => FIXED_NOW,
    })

    const entry = await provider.getEntry('gehen', 'de')
    expect(entry.title).toBe('gehen')
    expect(mock).toHaveBeenCalledTimes(1)
  })
})
