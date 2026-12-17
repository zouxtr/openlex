import { getLanguage, type LanguageCode } from '../../data/languages'
import { detectLanguage, type LanguageDetectionResult } from './detection'

export type TranslationSourceChoice = LanguageCode | 'detect'

export interface SourceLanguageResolution {
  readonly canSubmit: boolean
  readonly sourceLanguage: LanguageCode | null
  readonly requiresConfirmation: boolean
  readonly detection?: LanguageDetectionResult
  readonly message?: string
}

export function resolveTranslationSource(
  text: string,
  choice: TranslationSourceChoice,
  confirmedDetected: LanguageCode | null = null,
): SourceLanguageResolution {
  if (!text.trim()) {
    return {
      canSubmit: false,
      sourceLanguage: null,
      requiresConfirmation: false,
    }
  }

  if (choice !== 'detect') {
    return {
      canSubmit: true,
      sourceLanguage: choice,
      requiresConfirmation: false,
    }
  }

  const detection = detectLanguage(text)
  if (!detection.language) {
    return {
      canSubmit: false,
      sourceLanguage: null,
      requiresConfirmation: true,
      detection,
      message:
        detection.reason === 'unsupported'
          ? 'Choose the source language manually.'
          : 'Type more text or choose the source language manually.',
    }
  }

  if (!detection.shouldConfirm) {
    return {
      canSubmit: true,
      sourceLanguage: detection.language,
      requiresConfirmation: false,
      detection,
    }
  }

  const detectedName = getLanguage(detection.language)?.name ?? detection.language
  if (confirmedDetected === detection.language) {
    return {
      canSubmit: true,
      sourceLanguage: detection.language,
      requiresConfirmation: false,
      detection,
    }
  }

  return {
    canSubmit: false,
    sourceLanguage: null,
    requiresConfirmation: true,
    detection,
    message: `Detected ${detectedName}. Confirm it or choose the source language manually.`,
  }
}
