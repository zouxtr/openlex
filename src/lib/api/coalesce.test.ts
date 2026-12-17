import { describe, expect, it, vi } from 'vitest'
import { RequestCoalescer } from './coalesce'

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('RequestCoalescer', () => {
  it('runs one loader for concurrent callers sharing a key', async () => {
    const coalescer = new RequestCoalescer()
    const gate = deferred<string>()
    const loader = vi.fn(async () => gate.promise)

    const first = coalescer.run('same', loader)
    const second = coalescer.run('same', loader)
    expect(coalescer.size).toBe(1)
    expect(loader).toHaveBeenCalledTimes(1)

    gate.resolve('value')
    await expect(Promise.all([first, second])).resolves.toEqual(['value', 'value'])
    await tick()
    expect(coalescer.size).toBe(0)
  })

  it('keeps different keys independent and retries after failure', async () => {
    const coalescer = new RequestCoalescer()
    const loaderA = vi.fn(async () => 'a')
    const loaderB = vi.fn(async () => 'b')
    await expect(Promise.all([coalescer.run('a', loaderA), coalescer.run('b', loaderB)])).resolves.toEqual(
      ['a', 'b'],
    )

    const failure = deferred<string>()
    const failing = coalescer.run('recover', async () => failure.promise)
    failure.reject(new Error('boom'))
    await expect(failing).rejects.toThrow('boom')
    await tick()
    expect(coalescer.size).toBe(0)

    const recoveryLoader = vi.fn(async () => 'recovered')
    await expect(coalescer.run('recover', recoveryLoader)).resolves.toBe('recovered')
    expect(recoveryLoader).toHaveBeenCalledTimes(1)
  })

  it('cancels only an aborted caller while other callers keep the shared request', async () => {
    const coalescer = new RequestCoalescer()
    const gate = deferred<string>()
    let sharedSignal: AbortSignal | undefined
    const loader = vi.fn(async (signal: AbortSignal) => {
      sharedSignal = signal
      return gate.promise
    })

    const firstController = new AbortController()
    const first = coalescer.run('shared', loader, firstController.signal)
    const second = coalescer.run('shared', loader)

    firstController.abort()
    await expect(first).rejects.toMatchObject({ kind: 'cancelled' })
    expect(sharedSignal?.aborted).toBe(false)

    gate.resolve('still running')
    await expect(second).resolves.toBe('still running')
    expect(loader).toHaveBeenCalledTimes(1)
  })

  it('aborts the shared loader only when every waiter cancels', async () => {
    const coalescer = new RequestCoalescer()
    let sharedSignal: AbortSignal | undefined
    const loader = vi.fn(
      async (signal: AbortSignal) =>
        new Promise<string>((_resolve, reject) => {
          sharedSignal = signal
          signal.addEventListener(
            'abort',
            () => reject(new DOMException('Aborted', 'AbortError')),
            { once: true },
          )
        }),
    )
    const firstController = new AbortController()
    const secondController = new AbortController()
    const first = coalescer.run('shared', loader, firstController.signal)
    const second = coalescer.run('shared', loader, secondController.signal)

    firstController.abort()
    await expect(first).rejects.toMatchObject({ kind: 'cancelled' })
    expect(sharedSignal?.aborted).toBe(false)

    secondController.abort()
    await expect(second).rejects.toMatchObject({ kind: 'cancelled' })
    expect(sharedSignal?.aborted).toBe(true)
    await tick()
    expect(coalescer.size).toBe(0)
  })

  it('does not call the loader for a pre-aborted caller', async () => {
    const coalescer = new RequestCoalescer()
    const controller = new AbortController()
    controller.abort()
    const loader = vi.fn(async () => 'never')
    await expect(coalescer.run('pre', loader, controller.signal)).rejects.toMatchObject({
      kind: 'cancelled',
    })
    expect(loader).not.toHaveBeenCalled()
  })
})
