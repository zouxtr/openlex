import { ApiError } from '../api/errors'
import { isTrustedWikimediaMediaUrl } from '../lexical/sanitize'
import type { TrainerAudioReference } from '../db/schema'

const ALLOWED_AUDIO_FIELDS = new Set(['url', 'mimeType', 'title', 'provider'])
const MAX_AUDIO_REFERENCES = 16
const MAX_AUDIO_FIELD_LENGTH = 200

export function normalizeAudioReferences(
  input: unknown,
  invalid: (message: string) => ApiError,
): TrainerAudioReference[] {
  if (input === undefined) return []
  if (!Array.isArray(input)) {
    throw invalid('The trainer audio list must be an array.')
  }
  if (input.length > MAX_AUDIO_REFERENCES) {
    throw invalid(`A trainer card can keep at most ${MAX_AUDIO_REFERENCES} audio files.`)
  }
  const seen = new Set<string>()
  const audio: TrainerAudioReference[] = []
  for (const item of input) {
    if (typeof item !== 'object' || item === null) {
      throw invalid('The trainer audio reference is missing.')
    }
    const candidate = item as Record<string, unknown>
    for (const key of Object.keys(candidate)) {
      if (!ALLOWED_AUDIO_FIELDS.has(key)) {
        throw invalid('The trainer audio reference contains unsupported fields.')
      }
    }
    if (
      typeof candidate.url !== 'string' ||
      !isTrustedWikimediaMediaUrl(candidate.url)
    ) {
      throw invalid('Trainer audio must use a trusted Wikimedia HTTPS URL.')
    }
    const url = new URL(candidate.url).href
    const reference: {
      url: string
      mimeType?: string
      title?: string
      provider?: string
    } = { url }
    for (const field of ['mimeType', 'title', 'provider'] as const) {
      const value = candidate[field]
      if (value === undefined) continue
      if (typeof value !== 'string' || !value.trim()) {
        throw invalid(`The trainer audio ${field} is invalid.`)
      }
      reference[field] = value.trim().slice(0, MAX_AUDIO_FIELD_LENGTH)
    }
    const key = `${reference.url}|${reference.mimeType ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    audio.push(reference)
  }
  return audio
}
