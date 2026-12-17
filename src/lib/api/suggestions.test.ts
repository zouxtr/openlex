import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LanguageCode } from '../../data/languages'
import { ApiError } from './errors'
import { SuggestionController } from './suggestions'

describe('SuggestionController', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('debounces input, cancels older work and calls the loader only for the latest query', async () => {
    const signals: AbortSignal[] = []
    const loader = vi.fn(
      async (_prefix: string, _language: LanguageCode, signal: AbortSignal) => {
        signals.push(signal)
        return ['Haus']
      },
    )
    const onResults = vi.fn()
    const onError = vi.fn()
    const controller = new SuggestionController({ load: loader, onResults, onError })

    controller.query('ha', 'de')
    await vi.advanceTimersByTimeAsync(100)
    controller.query('hau', 'en')

    await vi.advanceTimersByTimeAsync(249)
    expect(loader).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(loader).toHaveBeenCalledTimes(1)
    expect(loader).toHaveBeenCalledWith('hau', 'en', expect.any(AbortSignal))
    expect(loader.mock.calls.some((call) => call[0] === 'ha')).toBe(false)
    expect(onResults).toHaveBeenCalledWith(['Haus'])
    expect(onError).not.toHaveBeenCalled()
  })

  it('ignores stale results after a newer query starts', async () => {
    const first = deferred<string[]>()
    const second = deferred<string[]>()
    const loaders = [first.promise, second.promise]
    let index = 0
    const signals: AbortSignal[] = []
    const loader = vi.fn(
      async (_prefix: string, _language: LanguageCode, signal: AbortSignal) => {
        signals.push(signal)
        return loaders[index++]!
      },
    )
    const onResults = vi.fn()
    const controller = new SuggestionController({
      load: loader,
      onResults,
      onError: vi.fn(),
      debounceMs: 10,
    })

    controller.query('ha', 'de')
    await vi.advanceTimersByTimeAsync(10)
    expect(signals[0]?.aborted).toBe(false)

    controller.query('haus', 'de')
    expect(signals[0]?.aborted).toBe(true)
    first.resolve(['OLD'])
    await flushMicrotasks()
    expect(onResults).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(10)
    second.resolve(['Haus', 'Häuser'])
    await flushMicrotasks()
    expect(onResults).toHaveBeenCalledExactlyOnceWith(['Haus', 'Häuser'])
  })

  it('reports only current errors with normalized ApiError values', async () => {
    const onResults = vi.fn()
    const onError = vi.fn()
    const controller = new SuggestionController({
      load: vi.fn(async () => {
        throw new ApiError('network', 'offline')
      }),
      onResults,
      onError,
      debounceMs: 5,
    })

    controller.query('haus', 'de')
    await vi.advanceTimersByTimeAsync(5)
    expect(onResults).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0]?.[0]).toMatchObject({ kind: 'network', message: 'offline' })
  })

  it('returns an empty result immediately for blank input and cancels pending work', async () => {
    const onResults = vi.fn()
    const signals: AbortSignal[] = []
    const controller = new SuggestionController({
      load: vi.fn(async (_p, _l, signal) => {
        signals.push(signal)
        return new Promise<string[]>(() => {})
      }),
      onResults,
      onError: vi.fn(),
      debounceMs: 10,
    })

    controller.query('haus', 'de')
    await vi.advanceTimersByTimeAsync(10)
    controller.query('   ', 'de')
    expect(signals[0]?.aborted).toBe(true)
    expect(onResults).toHaveBeenCalledWith([])
  })

  it('cancel aborts the active request and suppresses later results', async () => {
    const gate = deferred<string[]>()
    const signals: AbortSignal[] = []
    const onResults = vi.fn()
    const controller = new SuggestionController({
      load: vi.fn(async (_p, _l, signal) => {
        signals.push(signal)
        return gate.promise
      }),
      onResults,
      onError: vi.fn(),
      debounceMs: 0,
    })

    controller.query('haus', 'de')
    await vi.advanceTimersByTimeAsync(0)
    controller.cancel()
    expect(signals[0]?.aborted).toBe(true)
    gate.resolve(['Haus'])
    await Promise.resolve()
    expect(onResults).not.toHaveBeenCalled()
  })
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

async function flushMicrotasks(): Promise<void> {
  for (let index = 0; index < 6; index += 1) await Promise.resolve()
}
