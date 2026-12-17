import { franc } from 'franc-min'
import type { LanguageCode } from '../../data/languages'

export type DetectionConfidence = 'low' | 'medium' | 'high'
export type DetectionReason =
  | 'empty'
  | 'too-short'
  | 'ambiguous'
  | 'unsupported'
  | 'needs-confirmation'
  | 'ready'

export interface LanguageDetectionResult {
  readonly language: LanguageCode | null
  readonly confidence: DetectionConfidence
  readonly shouldConfirm: boolean
  readonly reason: DetectionReason
}

const FRANC_TO_LANGUAGE: Readonly<Record<string, LanguageCode>> = {
  ara: 'ar',
  bos: 'bs',
  bul: 'bg',
  cat: 'ca',
  ces: 'cs',
  cmn: 'zh',
  dan: 'da',
  deu: 'de',
  ell: 'el',
  eng: 'en',
  est: 'et',
  fas: 'fa',
  fin: 'fi',
  fra: 'fr',
  heb: 'he',
  hin: 'hi',
  hrv: 'hr',
  hun: 'hu',
  ind: 'id',
  isl: 'is',
  ita: 'it',
  jpn: 'ja',
  kor: 'ko',
  lat: 'la',
  lav: 'lv',
  lit: 'lt',
  ltz: 'lb',
  msa: 'ms',
  nld: 'nl',
  nob: 'no',
  nno: 'no',
  pes: 'fa',
  pol: 'pl',
  por: 'pt',
  ron: 'ro',
  rus: 'ru',
  slk: 'sk',
  slv: 'sl',
  spa: 'es',
  sqi: 'sq',
  srp: 'sr',
  swe: 'sv',
  tha: 'th',
  tur: 'tr',
  ukr: 'uk',
  vie: 'vi',
  zho: 'zh',
  zsm: 'ms',
}

export function detectLanguage(text: string): LanguageDetectionResult {
  const trimmed = text.trim()
  if (!trimmed) {
    return {
      language: null,
      confidence: 'low',
      shouldConfirm: true,
      reason: 'empty',
    }
  }

  const characters = [...trimmed].length
  const words = trimmed
    .split(/\s+/u)
    .filter((token) => /[\p{L}\p{N}]/u.test(token)).length
  const detected = franc(trimmed)

  if (detected === 'und') {
    return {
      language: null,
      confidence: 'low',
      shouldConfirm: true,
      reason: characters >= 16 && words >= 3 ? 'ambiguous' : 'too-short',
    }
  }

  const language = FRANC_TO_LANGUAGE[detected]
  if (!language) {
    return {
      language: null,
      confidence: 'low',
      shouldConfirm: true,
      reason: 'unsupported',
    }
  }

  const confidence: DetectionConfidence =
    characters >= 40 && words >= 5
      ? 'high'
      : characters >= 20 && words >= 3
        ? 'medium'
        : 'low'

  if (confidence === 'high') {
    return {
      language,
      confidence,
      shouldConfirm: false,
      reason: 'ready',
    }
  }

  return {
    language,
    confidence,
    shouldConfirm: true,
    reason: confidence === 'medium' ? 'needs-confirmation' : 'too-short',
  }
}
