import { cancelledError } from './errors'

interface InFlightEntry {
  readonly promise: Promise<unknown>
  readonly controller: AbortController
  waiters: number
  settled: boolean
}

export class RequestCoalescer {
  private readonly inFlight = new Map<string, InFlightEntry>()

  get size(): number {
    return this.inFlight.size
  }

  run<T>(
    key: string,
    loader: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    if (signal?.aborted) {
      return Promise.reject(cancelledError(undefined, signal.reason))
    }

    let entry = this.inFlight.get(key)
    if (!entry) {
      const controller = new AbortController()
      let result: Promise<T>
      try {
        result = Promise.resolve(loader(controller.signal))
      } catch (error) {
        result = Promise.reject(error)
      }
      const promise = result.finally(() => {
        const current = this.inFlight.get(key)
        if (current?.controller === controller) {
          current.settled = true
          this.inFlight.delete(key)
        }
      })
      entry = {
        promise,
        controller,
        waiters: 0,
        settled: false,
      }
      this.inFlight.set(key, entry)
    }

    const activeEntry = entry
    activeEntry.waiters += 1

    return new Promise<T>((resolve, reject) => {
      let finished = false

      const cleanup = () => {
        signal?.removeEventListener('abort', onAbort)
      }
      const onAbort = () => {
        if (finished) return
        finished = true
        activeEntry.waiters -= 1
        cleanup()
        if (activeEntry.waiters <= 0 && !activeEntry.settled) {
          activeEntry.controller.abort(signal?.reason)
        }
        reject(cancelledError(undefined, signal?.reason))
      }

      signal?.addEventListener('abort', onAbort, { once: true })
      activeEntry.promise.then(
        (value) => {
          if (finished) return
          finished = true
          cleanup()
          resolve(value as T)
        },
        (error: unknown) => {
          if (finished) return
          finished = true
          cleanup()
          reject(error)
        },
      )
    })
  }
}
