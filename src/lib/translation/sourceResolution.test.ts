import { describe, expect, it } from 'vitest'
import { resolveTranslationSource } from './sourceResolution'

const LONG_ENGLISH =
  'This is a complete English sentence with enough words for reliable language detection.'

describe('translation source-language resolution', () => {
  it('does not allow empty text to be submitted', () => {
    expect(resolveTranslationSource('   ', 'en')).toEqual({
      canSubmit: false,
      sourceLanguage: null,
      requiresConfirmation: false,
    })
    expect(resolveTranslationSource('   ', 'detect')).toMatchObject({
      canSubmit: false,
      sourceLanguage: null,
    })
  })

  it('uses an explicit source language without detection', () => {
    expect(resolveTranslationSource('Haus', 'de')).toEqual({
      canSubmit: true,
      sourceLanguage: 'de',
      requiresConfirmation: false,
    })
  })

  it('auto-submits only high-confidence supported detections', () => {
    const result = resolveTranslationSource(LONG_ENGLISH, 'detect')
    expect(result).toMatchObject({
      canSubmit: true,
      sourceLanguage: 'en',
      requiresConfirmation: false,
    })
    expect(result.detection?.confidence).toBe('high')
  })

  it('requires user confirmation for uncertain detections before submitting', () => {
    const phrase = 'Bonjour, comment allez-vous aujourd’hui ?'
    const unresolved = resolveTranslationSource(phrase, 'detect')
    expect(unresolved.canSubmit).toBe(false)
    expect(unresolved.sourceLanguage).toBeNull()
    expect(unresolved.requiresConfirmation).toBe(true)
    expect(unresolved.detection?.language).toBe('fr')
    expect(unresolved.message).toContain('Detected French')

    expect(resolveTranslationSource(phrase, 'detect', 'de').canSubmit).toBe(false)
    expect(resolveTranslationSource(phrase, 'detect', 'fr')).toMatchObject({
      canSubmit: true,
      sourceLanguage: 'fr',
      requiresConfirmation: false,
    })
  })

  it('never auto-submits unresolved or unsupported detections', () => {
    const short = resolveTranslationSource('Haus', 'detect')
    expect(short.canSubmit).toBe(false)
    expect(short.requiresConfirmation).toBe(true)
    expect(short.message).toContain('Type more text')

    const unsupported = resolveTranslationSource(
      'Habari ya asubuhi, ninafurahi kukuona leo. Hii ni lugha ya Kiswahili.',
      'detect',
      'de',
    )
    expect(unsupported.canSubmit).toBe(false)
    expect(unsupported.sourceLanguage).toBeNull()
    expect(unsupported.requiresConfirmation).toBe(true)
    expect(unsupported.detection?.reason).toBe('unsupported')
    expect(unsupported.message).toBe('Choose the source language manually.')
  })
})
