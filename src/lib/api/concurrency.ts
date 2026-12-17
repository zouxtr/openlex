import { cancelledError } from './errors'

interface QueueEntry {
  readonly start: () => void
  readonly reject: (reason?: unknown) => void
  readonly signal?: AbortSignal
  readonly onAbort?: () => void
}

export class ConcurrencyLimiter {
  private active = 0
  private readonly queue: QueueEntry[] = []
  readonly maxConcurrent: number

  constructor(maxConcurrent: number) {
    if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) {
      throw new RangeError('maxConcurrent must be a positive integer')
    }
    this.maxConcurrent = maxConcurrent
  }

  get activeCount(): number {
    return this.active
  }

  get pendingCount(): number {
    return this.queue.length
  }

  run<T>(
    task: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    if (signal?.aborted) return Promise.reject(cancelledError(undefined, signal.reason))

    return new Promise<T>((resolve, reject) => {
      const start = () => {
        this.active += 1
        const taskSignal = signal ?? new AbortController().signal
        let result: Promise<T>
        try {
          result = task(taskSignal)
        } catch (error) {
          result = Promise.reject(error)
        }
        result
          .then(
            (value) => resolve(value),
            (error: unknown) => reject(error),
          )
          .finally(() => {
            this.active -= 1
            this.runNext()
          })
      }

      if (this.active < this.maxConcurrent) {
        start()
        return
      }

      const entry: QueueEntry = {
        start,
        reject,
        signal,
        onAbort: signal
          ? () => {
              const index = this.queue.indexOf(entry)
              if (index !== -1) this.queue.splice(index, 1)
              reject(cancelledError(undefined, signal.reason))
            }
          : undefined,
      }
      signal?.addEventListener('abort', entry.onAbort!, { once: true })
      this.queue.push(entry)
    })
  }

  private runNext(): void {
    if (this.active >= this.maxConcurrent) return
    const next = this.queue.shift()
    if (!next) return
    if (next.signal && next.onAbort) {
      next.signal.removeEventListener('abort', next.onAbort)
    }
    next.start()
  }
}
