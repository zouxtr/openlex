import type { LanguageCode } from '../../data/languages'
import { API_POLICY } from './policy'
import { toApiError, type ApiError } from './errors'

export interface SuggestionLoader {
  (prefix: string, language: LanguageCode, signal: AbortSignal): Promise<string[]>
}

export interface SuggestionControllerOptions {
  readonly load: SuggestionLoader
  readonly onResults: (results: string[]) => void
  readonly onError: (error: ApiError) => void
  readonly debounceMs?: number
}

export class SuggestionController {
  private timer: ReturnType<typeof setTimeout> | undefined
  private controller: AbortController | undefined
  private sequence = 0
  private readonly debounceMs: number

  constructor(private readonly options: SuggestionControllerOptions) {
    this.debounceMs = options.debounceMs ?? API_POLICY.suggestions.debounceMs
  }

  query(prefix: string, language: LanguageCode): void {
    this.clearTimer()
    this.controller?.abort()
    this.controller = undefined

    const normalized = prefix.trim()
    if (!normalized) {
      this.sequence += 1
      this.options.onResults([])
      return
    }

    const sequence = ++this.sequence
    const controller = new AbortController()
    this.controller = controller
    this.timer = setTimeout(() => {
      this.timer = undefined
      if (sequence !== this.sequence || controller.signal.aborted) return

      void this.options
        .load(normalized, language, controller.signal)
        .then((results) => {
          if (sequence !== this.sequence || controller.signal.aborted) return
          this.options.onResults(results)
        })
        .catch((error: unknown) => {
          if (sequence !== this.sequence || controller.signal.aborted) return
          this.options.onError(toApiError(error))
        })
    }, this.debounceMs)
  }

  cancel(): void {
    this.clearTimer()
    this.controller?.abort()
    this.controller = undefined
    this.sequence += 1
  }

  private clearTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
  }
}
