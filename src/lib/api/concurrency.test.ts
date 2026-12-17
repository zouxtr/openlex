import { describe, expect, it } from 'vitest'
import { ConcurrencyLimiter } from './concurrency'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('ConcurrencyLimiter', () => {
  it('rejects an invalid concurrency limit', () => {
    expect(() => new ConcurrencyLimiter(0)).toThrow(RangeError)
    expect(() => new ConcurrencyLimiter(1.5)).toThrow(RangeError)
  })

  it('caps active work and starts queued tasks as slots free up', async () => {
    const limiter = new ConcurrencyLimiter(2)
    const gates = Array.from({ length: 4 }, () => deferred<number>())
    const started: number[] = []

    const tasks = gates.map((gate, index) =>
      limiter.run(async () => {
        started.push(index)
        return gate.promise
      }),
    )

    await tick()
    expect(started).toEqual([0, 1])
    expect(limiter.activeCount).toBe(2)
    expect(limiter.pendingCount).toBe(2)

    gates[0]!.resolve(10)
    await expect(tasks[0]).resolves.toBe(10)
    await tick()
    expect(started).toEqual([0, 1, 2])
    expect(limiter.activeCount).toBe(2)
    expect(limiter.pendingCount).toBe(1)

    gates[1]!.resolve(11)
    gates[2]!.resolve(12)
    gates[3]!.resolve(13)
    await expect(Promise.all(tasks)).resolves.toEqual([10, 11, 12, 13])
    await tick()
    expect(limiter.activeCount).toBe(0)
    expect(limiter.pendingCount).toBe(0)
  })

  it('releases a slot after task failure', async () => {
    const limiter = new ConcurrencyLimiter(1)
    const failing = limiter.run(async () => {
      throw new Error('task failed')
    })
    const next = limiter.run(async () => 'ok')
    await expect(failing).rejects.toThrow('task failed')
    await expect(next).resolves.toBe('ok')
    expect(limiter.activeCount).toBe(0)
  })

  it('rejects a queued task when its signal aborts before starting', async () => {
    const limiter = new ConcurrencyLimiter(1)
    const gate = deferred<void>()
    const started: string[] = []
    const first = limiter.run(async () => {
      started.push('first')
      await gate.promise
      return 'first'
    })
    const controller = new AbortController()
    const queued = limiter.run(
      async () => {
        started.push('aborted')
        return 'aborted'
      },
      controller.signal,
    )
    expect(limiter.pendingCount).toBe(1)
    controller.abort()
    await expect(queued).rejects.toMatchObject({ kind: 'cancelled' })
    expect(limiter.pendingCount).toBe(0)
    expect(started).toEqual(['first'])

    gate.resolve()
    await expect(first).resolves.toBe('first')
    await tick()
    expect(started).toEqual(['first'])
  })

  it('passes the abort signal into active work and accepts pre-aborted tasks', async () => {
    const limiter = new ConcurrencyLimiter(1)
    const preAborted = new AbortController()
    preAborted.abort()
    const mock = async () => 'never'
    await expect(limiter.run(mock, preAborted.signal)).rejects.toMatchObject({
      kind: 'cancelled',
    })
    expect(limiter.activeCount).toBe(0)
  })
})
