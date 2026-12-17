import { describe, expect, it, vi } from 'vitest'
import { ConcurrencyLimiter } from './concurrency'
import { LibreTranslateProvider, parseLibreTranslateConfig } from './libreTranslate'
import { MyMemoryProvider } from './mymemory'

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

describe('parseLibreTranslateConfig', () => {
  it('normalizes valid endpoint and key values', () => {
    expect(
      parseLibreTranslateConfig({
        endpoint: ' https://translate.example/api/ ',
        apiKey: '  secret  ',
      }),
    ).toEqual({
      endpoint: 'https://translate.example/api',
      apiKey: 'secret',
    })
    expect(
      parseLibreTranslateConfig({ endpoint: 'http://localhost:5000/', apiKey: '   ' }),
    ).toEqual({ endpoint: 'http://localhost:5000' })
    expect(parseLibreTranslateConfig({ endpoint: 'http://127.0.0.1:5000' })).toEqual({
      endpoint: 'http://127.0.0.1:5000',
    })
    expect(parseLibreTranslateConfig({ endpoint: 'https://translate.example/translate/' })).toEqual({
      endpoint: 'https://translate.example/translate',
    })
  })

  it.each([
    null,
    { endpoint: '' },
    { endpoint: 'not a url' },
    { endpoint: 'http://translate.example' },
    { endpoint: 'ftp://translate.example' },
    { endpoint: 'https://user:password@translate.example' },
    { endpoint: 'https://translate.example/?key=secret' },
    { endpoint: 'https://translate.example/api?x=1' },
    { endpoint: 'https://translate.example/#fragment' },
    { endpoint: 'https://translate.example', apiKey: 123 },
    { endpoint: 'https://translate.example', apiKey: 'bad\nkey' },
    { endpoint: 'https://translate.example', apiKey: 'x'.repeat(513) },
  ])('rejects invalid configuration %j', (input) => {
    expect(() => parseLibreTranslateConfig(input)).toThrow(
      expect.objectContaining({ kind: 'config' }),
    )
  })
})

describe('MyMemoryProvider', () => {
  it('returns a translation and sends the expected language pair and text', async () => {
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse({
        responseStatus: 200,
        responseDetails: '',
        responseData: { translatedText: 'Das Haus', match: 1 },
      }),
    )
    const provider = new MyMemoryProvider({
      fetchImpl: asFetch(mock),
      limiter: new ConcurrencyLimiter(2),
    })
    expect(provider.id).toBe('mymemory')
    expect(provider.limits.maxRequestBytes).toBe(500)
    expect(provider.limits.dailyCharacterLimit).toBe(5000)
    expect(provider.attribution.name).toBe('MyMemory')

    const result = await provider.translate('house', 'en', 'de')
    expect(result).toBe('Das Haus')
    expect(mock).toHaveBeenCalledTimes(1)
    const url = new URL(String(mock.mock.calls[0]?.[0]))
    expect(`${url.origin}${url.pathname}`).toBe('https://api.mymemory.translated.net/get')
    expect(url.searchParams.get('q')).toBe('house')
    expect(url.searchParams.get('langpair')).toBe('en|de')
    expect(url.searchParams.get('de')).toBeNull()
    expect(mock.mock.calls[0]?.[1]?.method).toBeUndefined()
    expect(mock.mock.calls[0]?.[1]?.headers).toEqual({ Accept: 'application/json' })
  })

  it('maps registry translation codes and sends an optional contact email', async () => {
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse({
        responseStatus: '200',
        responseDetails: '',
        responseData: { translatedText: '房子' },
      }),
    )
    const provider = new MyMemoryProvider({
      contactEmail: ' learner@example.com ',
      fetchImpl: asFetch(mock),
      limiter: new ConcurrencyLimiter(2),
    })
    await expect(provider.translate('house', 'en', 'zh')).resolves.toBe('房子')
    const url = new URL(String(mock.mock.calls[0]?.[0]))
    expect(url.searchParams.get('langpair')).toBe('en|zh-CN')
    expect(url.searchParams.get('de')).toBe('learner@example.com')
  })

  it('normalizes a quota error returned with HTTP 200 and never retries it', async () => {
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse({
        responseStatus: 403,
        quotaFinished: true,
        responseDetails:
          'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS FOR TODAY. NEXT AVAILABLE IN 12 HOURS.',
        responseData: { translatedText: '', match: 0 },
      }),
    )
    const provider = new MyMemoryProvider({
      fetchImpl: asFetch(mock),
      limiter: new ConcurrencyLimiter(2),
    })
    await expect(provider.translate('house', 'en', 'de')).rejects.toMatchObject({
      kind: 'quota',
      provider: 'mymemory',
    })
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('normalizes provider status errors and malformed payloads', async () => {
    const badLanguageMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse({
        responseStatus: 400,
        responseDetails: 'PLEASE SELECT TWO DISTINCT LANGUAGES',
        responseData: { translatedText: '' },
      }),
    )
    const badLanguageProvider = new MyMemoryProvider({
      fetchImpl: asFetch(badLanguageMock),
    })
    await expect(badLanguageProvider.translate('house', 'en', 'de')).rejects.toMatchObject({
      kind: 'config',
    })

    const emptyMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () =>
      jsonResponse({
        responseStatus: 200,
        responseData: { translatedText: '   ' },
      }),
    )
    await expect(
      new MyMemoryProvider({ fetchImpl: asFetch(emptyMock) }).translate('house', 'en', 'de'),
    ).rejects.toMatchObject({ kind: 'invalid-response' })

    const malformedMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse({ unexpected: true }))
    await expect(
      new MyMemoryProvider({ fetchImpl: asFetch(malformedMock) }).translate('house', 'en', 'de'),
    ).rejects.toMatchObject({ kind: 'invalid-response' })
  })

  it('does not retry HTTP 429 and rejects oversized, empty or same-language requests before fetching', async () => {
    const rateLimited = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response('rate limited', { status: 429 }))
    const provider = new MyMemoryProvider({ fetchImpl: asFetch(rateLimited) })
    await expect(provider.translate('house', 'en', 'de')).rejects.toMatchObject({
      kind: 'quota',
      status: 429,
    })
    expect(rateLimited).toHaveBeenCalledTimes(1)

    const unused = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse({}))
    const guarded = new MyMemoryProvider({ fetchImpl: asFetch(unused) })
    await expect(guarded.translate('é'.repeat(251), 'en', 'de')).rejects.toMatchObject({
      kind: 'invalid-request',
      code: 'request-too-large',
    })
    await expect(guarded.translate('   ', 'en', 'de')).rejects.toMatchObject({
      kind: 'invalid-request',
    })
    await expect(guarded.translate('house', 'en', 'en')).rejects.toMatchObject({
      kind: 'invalid-request',
    })
    expect(unused).not.toHaveBeenCalled()
  })

  it('rejects an invalid contact email at construction time', () => {
    expect(() => new MyMemoryProvider({ contactEmail: 'not-an-email' })).toThrow(
      expect.objectContaining({ kind: 'config' }),
    )
  })
})

describe('LibreTranslateProvider', () => {
  it('posts to the configured endpoint and keeps the key in the body, never in the URL', async () => {
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse({ translatedText: 'Haus' }))
    const provider = new LibreTranslateProvider(
      { endpoint: 'https://translate.example/api/', apiKey: 'top-secret-key' },
      { fetchImpl: asFetch(mock), limiter: new ConcurrencyLimiter(1) },
    )

    await expect(provider.translate('house', 'en', 'de')).resolves.toBe('Haus')
    const [input, init] = mock.mock.calls[0]!
    const url = String(input)
    expect(url).toBe('https://translate.example/api/translate')
    expect(url).not.toContain('top-secret-key')
    expect(url).not.toMatch(/[?&](key|api_key)=/i)
    expect(init?.method).toBe('POST')
    expect(init?.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
    })
    expect(JSON.parse(String(init?.body))).toEqual({
      q: 'house',
      source: 'en',
      target: 'de',
      format: 'text',
      api_key: 'top-secret-key',
    })
  })

  it('does not double-append /translate and omits an empty key', async () => {
    const mock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse({ translatedText: 'Haus' }))
    const provider = new LibreTranslateProvider(
      { endpoint: 'https://translate.example/translate/' },
      { fetchImpl: asFetch(mock) },
    )
    await provider.translate('house', 'en', 'de')
    const [input, init] = mock.mock.calls[0]!
    expect(String(input)).toBe('https://translate.example/translate')
    expect(JSON.parse(String(init?.body))).not.toHaveProperty('api_key')
  })

  it('validates responses and rejects invalid requests before fetching', async () => {
    const invalidResponseMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse({ unexpected: true }))
    const invalidProvider = new LibreTranslateProvider(
      { endpoint: 'https://translate.example' },
      { fetchImpl: asFetch(invalidResponseMock) },
    )
    await expect(invalidProvider.translate('house', 'en', 'de')).rejects.toMatchObject({
      kind: 'invalid-response',
    })

    const deniedMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => new Response('denied', { status: 401 }))
    const deniedProvider = new LibreTranslateProvider(
      { endpoint: 'https://translate.example' },
      { fetchImpl: asFetch(deniedMock) },
    )
    await expect(deniedProvider.translate('house', 'en', 'de')).rejects.toMatchObject({
      kind: 'config',
      status: 401,
    })

    const unused = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(async () => jsonResponse({}))
    const guarded = new LibreTranslateProvider(
      { endpoint: 'https://translate.example' },
      { fetchImpl: asFetch(unused) },
    )
    await expect(guarded.translate('x'.repeat(5001), 'en', 'de')).rejects.toMatchObject({
      kind: 'invalid-request',
    })
    await expect(guarded.translate('house', 'en', 'en')).rejects.toMatchObject({
      kind: 'invalid-request',
    })
    expect(unused).not.toHaveBeenCalled()
  })

  it('rejects invalid configuration when constructed with unsafe values', () => {
    expect(
      () =>
        new LibreTranslateProvider(
          { endpoint: 'https://translate.example/?key=secret' },
          { fetchImpl: vi.fn() as unknown as typeof fetch },
        ),
    ).toThrow(expect.objectContaining({ kind: 'config' }))
  })
})
