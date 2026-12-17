import { describe, expect, it } from 'vitest'
import { detectLanguage } from './detection'

describe('detectLanguage', () => {
  it('returns empty state for blank input', () => {
    expect(detectLanguage('   ')).toEqual({
      language: null,
      confidence: 'low',
      shouldConfirm: true,
      reason: 'empty',
    })
  })

  it('detects long English and German text with high confidence', () => {
    const english = detectLanguage(
      'This is a complete English sentence with plenty of words for reliable detection.',
    )
    expect(english).toMatchObject({
      language: 'en',
      confidence: 'high',
      shouldConfirm: false,
      reason: 'ready',
    })

    const german = detectLanguage(
      'Das ist ein vollständiger deutscher Satz mit genügend Wörtern.',
    )
    expect(german).toMatchObject({
      language: 'de',
      confidence: 'high',
      shouldConfirm: false,
      reason: 'ready',
    })
  })

  it('flags short or medium phrases for confirmation rather than auto-submitting', () => {
    const medium = detectLanguage('Bonjour, comment allez-vous aujourd’hui ?')
    expect(medium.language).toBe('fr')
    expect(medium.shouldConfirm).toBe(true)
    expect(medium.confidence).not.toBe('high')

    const short = detectLanguage('Bonjour le monde')
    expect(short.language).toBe('fr')
    expect(short.shouldConfirm).toBe(true)
    expect(short.confidence).toBe('low')
    expect(short.reason).toBe('too-short')
  })

  it('returns no language for very short ambiguous text', () => {
    expect(detectLanguage('Haus')).toMatchObject({
      language: null,
      confidence: 'low',
      shouldConfirm: true,
    })
  })

  it('maps supported three-letter codes including variants', () => {
    expect(detectLanguage('今日はとても良い天気ですね。')).toMatchObject({
      language: 'ja',
      shouldConfirm: true,
    })
    expect(detectLanguage('Hola, ¿cómo estás? Esta es una frase más larga para probar el idioma.')).toMatchObject({
      language: 'es',
    })
  })

  it('rejects unsupported detected languages instead of mis-mapping them', () => {
    const result = detectLanguage(
      'Habari ya asubuhi, ninafurahi kukuona leo. Hii ni lugha ya Kiswahili.',
    )
    expect(result).toMatchObject({
      language: null,
      confidence: 'low',
      shouldConfirm: true,
      reason: 'unsupported',
    })
  })
})
