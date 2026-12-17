import { describe, expect, it, vi } from 'vitest'
import { fetchJson } from './http'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function asFetch(mock: ReturnType<typeof vi.fn>): typeof fetch {
  return mock as unknown as typeof fetch
}

describe('fetchJson', () => {
  it('returns parsed JSON and forwards request options', async () => {
    const mock = vi.fn(async () => jsonResponse({ ok: true, value: 42 }))
    const result = await fetchJson<{ ok: boolean; value: number }>('https://example.test/data', {
      method: 'POST',
      body: '{"a":1}',
      headers: { Accept: 'application/json' },
      provider: 'test',
      fetchImpl: asFetch(mock),
    })

    expect(result).toEqual({ ok: true, value: 42 })
    expect(mock).toHaveBeenCalledTimes(1)
    const [url, init] = mock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://example.test/data')
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{"a":1}')
    expect(init.headers).toEqual({ Accept: 'application/json' })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('retries transient 5xx responses and then succeeds', async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'temporary' }, 503))
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
    const result = await fetchJson('https://example.test/retry', {
      provider: 'test',
      maxRetries: 2,
      retryBaseDelayMs: 0,
      fetchImpl: asFetch(mock),
    })
    expect(result).toEqual({ ok: true })
    expect(mock).toHaveBeenCalledTimes(2)
  })

  it('stops retrying after the bounded retry count', async () => {
    const mock = vi.fn(async () => jsonResponse({ error: 'down' }, 500))
    await expect(
      fetchJson('https://example.test/down', {
        provider: 'test',
        maxRetries: 2,
        retryBaseDelayMs: 0,
        fetchImpl: asFetch(mock),
      }),
    ).rejects.toMatchObject({ kind: 'http', status: 500, retryable: true })
    expect(mock).toHaveBeenCalledTimes(3)
  })

  it.each([
    [429, 'quota', 'http-429'],
    [401, 'config', 'http-401'],
    [403, 'config', 'http-403'],
    [400, 'http', 'http-400'],
    [404, 'http', 'http-404'],
  ] as const)('does not retry HTTP %i and normalizes it as %s', async (status, kind, code) => {
    const mock = vi.fn(async () => jsonResponse({ error: 'failure' }, status))
    await expect(
      fetchJson('https://example.test/error', {
        provider: 'test',
        maxRetries: 2,
        retryBaseDelayMs: 0,
        fetchImpl: asFetch(mock),
      }),
    ).rejects.toMatchObject({ kind, status, code })
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('normalizes network failures and retries them only when allowed', async () => {
    const mock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
    await expect(
      fetchJson('https://example.test/network', {
        provider: 'test',
        maxRetries: 1,
        retryBaseDelayMs: 0,
        fetchImpl: asFetch(mock),
      }),
    ).resolves.toEqual({ ok: true })
    expect(mock).toHaveBeenCalledTimes(2)

    const failingMock = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(
      fetchJson('https://example.test/network', {
        provider: 'test',
        maxRetries: 0,
        fetchImpl: asFetch(failingMock),
      }),
    ).rejects.toMatchObject({ kind: 'network', retryable: true })
  })

  it('returns invalid-response when a successful HTTP body is not JSON', async () => {
    const mock = vi.fn(async () => new Response('not json', { status: 200 }))
    await expect(
      fetchJson('https://example.test/bad-json', {
        provider: 'test',
        maxRetries: 0,
        fetchImpl: asFetch(mock),
      }),
    ).rejects.toMatchObject({ kind: 'invalid-response' })
  })

  it('aborts a timed-out request as a timeout error', async () => {
    const mock = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          )
        }),
    )
    await expect(
      fetchJson('https://example.test/slow', {
        provider: 'test',
        timeoutMs: 10,
        maxRetries: 0,
        fetchImpl: asFetch(mock),
      }),
    ).rejects.toMatchObject({ kind: 'timeout', retryable: true })
  })

  it('cancels an in-flight request with the caller signal without retrying', async () => {
    const mock = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          )
        }),
    )
    const controller = new AbortController()
    const promise = fetchJson('https://example.test/cancel', {
      provider: 'test',
      signal: controller.signal,
      maxRetries: 2,
      retryBaseDelayMs: 0,
      fetchImpl: asFetch(mock),
    })
    controller.abort()
    await expect(promise).rejects.toMatchObject({ kind: 'cancelled', retryable: false })
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('honours cancellation during retry backoff', async () => {
    const mock = vi.fn(async () => jsonResponse({ error: 'temporary' }, 503))
    const controller = new AbortController()
    const promise = fetchJson('https://example.test/backoff', {
      provider: 'test',
      signal: controller.signal,
      maxRetries: 2,
      retryBaseDelayMs: 200,
      fetchImpl: asFetch(mock),
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    controller.abort()
    await expect(promise).rejects.toMatchObject({ kind: 'cancelled' })
    expect(mock).toHaveBeenCalledTimes(1)
  })

  it('rejects pre-aborted signals without starting a fetch', async () => {
    const controller = new AbortController()
    controller.abort()
    const mock = vi.fn(async () => jsonResponse({ ok: true }))
    await expect(
      fetchJson('https://example.test/pre-aborted', {
        signal: controller.signal,
        fetchImpl: asFetch(mock),
      }),
    ).rejects.toMatchObject({ kind: 'cancelled' })
    expect(mock).not.toHaveBeenCalled()
  })
})
