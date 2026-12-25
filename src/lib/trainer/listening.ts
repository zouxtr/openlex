import type { TrainerAudioReference, TrainerCard } from '../db/schema'
import { resolveTrustedMediaUrl } from '../lexical/sanitize'

export interface ListeningCapabilityOptions {
  readonly speechSupported: boolean
}

export type ListeningCapability =
  | {
      readonly available: true
      readonly source: 'retained-audio' | 'browser-speech' | 'retained-audio-and-speech'
      readonly retainedAudio: readonly TrainerAudioReference[]
      readonly label: string
    }
  | {
      readonly available: false
      readonly reason: string
    }

export function playableRetainedAudio(
  card: Pick<TrainerCard, 'audio'>,
): TrainerAudioReference[] {
  return card.audio.filter((item) => resolveTrustedMediaUrl(item.url) !== null)
}

export function getListeningCapability(
  card: Pick<TrainerCard, 'audio'>,
  options: ListeningCapabilityOptions,
): ListeningCapability {
  const retainedAudio = playableRetainedAudio(card)
  if (retainedAudio.length > 0 && options.speechSupported) {
    return {
      available: true,
      source: 'retained-audio-and-speech',
      retainedAudio,
      label:
        'Play retained pronunciation, or use the labelled browser voice fallback generated on this device.',
    }
  }
  if (retainedAudio.length > 0) {
    return {
      available: true,
      source: 'retained-audio',
      retainedAudio,
      label: 'Play retained pronunciation from the saved card audio.',
    }
  }
  if (options.speechSupported) {
    return {
      available: true,
      source: 'browser-speech',
      retainedAudio: [],
      label:
        'Play browser voice (fallback) generated on this device. This is not retained card audio.',
    }
  }
  return {
    available: false,
    reason:
      'Listening review is unavailable for this card: it has no retained playable audio and this browser does not support speech synthesis.',
  }
}
