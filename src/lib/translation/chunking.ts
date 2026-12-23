import { ApiError } from '../api/errors'
import { utf8ByteLength } from './bytes'

export const DEFAULT_MAX_CHUNK_BYTES = 450

export interface TranslationChunk {
  readonly index: number
  readonly leadingWhitespace: string
  readonly text: string
}

export interface ChunkedText {
  readonly chunks: readonly TranslationChunk[]
  readonly trailingWhitespace: string
}

interface SentenceUnit {
  readonly leadingWhitespace: string
  readonly text: string
}

const SENTENCE_END = /[.!?…。！？]/u
const SENTENCE_CLOSER = /["'”’»)\]}]/u
const WHITESPACE = /\s/u

function isWhitespace(value: string | undefined): boolean {
  return value !== undefined && WHITESPACE.test(value)
}

function splitGraphemes(value: string): string[] {
  if (
    typeof Intl !== 'undefined' &&
    typeof Intl.Segmenter === 'function'
  ) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    return Array.from(segmenter.segment(value), (part) => part.segment)
  }
  return Array.from(value)
}

function extractSentenceUnits(text: string): {
  readonly units: readonly SentenceUnit[]
  readonly trailingWhitespace: string
} {
  const characters = Array.from(text)
  const units: SentenceUnit[] = []
  let index = 0
  let pendingWhitespace = ''

  while (index < characters.length) {
    while (index < characters.length && isWhitespace(characters[index])) {
      pendingWhitespace += characters[index]
      index += 1
    }
    if (index >= characters.length) break

    let sentence = ''
    while (index < characters.length) {
      const character = characters[index]!
      sentence += character
      index += 1
      if (!SENTENCE_END.test(character)) continue

      while (
        index < characters.length &&
        (SENTENCE_END.test(characters[index]!) || SENTENCE_CLOSER.test(characters[index]!))
      ) {
        sentence += characters[index]
        index += 1
      }
      if (index >= characters.length || isWhitespace(characters[index])) break
    }

    units.push({ leadingWhitespace: pendingWhitespace, text: sentence })
    pendingWhitespace = ''
  }

  return { units, trailingWhitespace: pendingWhitespace }
}

function assertChunkBytes(text: string, maxBytes: number): void {
  if (utf8ByteLength(text) > maxBytes) {
    throw new ApiError(
      'invalid-request',
      `A translation chunk exceeded ${maxBytes} UTF-8 bytes.`,
      { code: 'chunk-too-large' },
    )
  }
}

function splitOversizedToken(
  token: string,
  maxBytes: number,
  leadingWhitespace: string,
  chunks: TranslationChunk[],
): void {
  let current = ''
  let currentLeading = leadingWhitespace
  for (const grapheme of splitGraphemes(token)) {
    if (utf8ByteLength(grapheme) > maxBytes) {
      throw new ApiError(
        'invalid-request',
        `A single character is larger than the ${maxBytes}-byte chunk limit.`,
        { code: 'chunk-too-small' },
      )
    }
    if (current && utf8ByteLength(current + grapheme) > maxBytes) {
      chunks.push({
        index: chunks.length,
        leadingWhitespace: currentLeading,
        text: current,
      })
      current = grapheme
      currentLeading = ''
    } else {
      current += grapheme
    }
  }
  if (current) {
    chunks.push({
      index: chunks.length,
      leadingWhitespace: currentLeading,
      text: current,
    })
  }
}

function splitOversizedText(
  text: string,
  leadingWhitespace: string,
  maxBytes: number,
  chunks: TranslationChunk[],
): void {
  const tokens = text.match(/\s+|\S+/gu) ?? []
  let current = ''
  let currentLeading = leadingWhitespace
  let pendingWhitespace = ''

  const flush = () => {
    if (!current) return
    assertChunkBytes(current, maxBytes)
    chunks.push({
      index: chunks.length,
      leadingWhitespace: currentLeading,
      text: current,
    })
    current = ''
    currentLeading = ''
  }

  for (const token of tokens) {
    if (/^\s+$/u.test(token)) {
      pendingWhitespace += token
      continue
    }

    if (utf8ByteLength(token) > maxBytes) {
      flush()
      const tokenLeading = current ? pendingWhitespace : currentLeading || pendingWhitespace
      splitOversizedToken(
        token,
        maxBytes,
        current ? pendingWhitespace : tokenLeading,
        chunks,
      )
      pendingWhitespace = ''
      currentLeading = ''
      continue
    }

    const candidate = current ? `${current}${pendingWhitespace}${token}` : token
    if (utf8ByteLength(candidate) <= maxBytes) {
      if (!current) currentLeading = currentLeading || pendingWhitespace
      current = candidate
      pendingWhitespace = ''
      continue
    }

    flush()
    current = token
    currentLeading = pendingWhitespace
    pendingWhitespace = ''
  }

  flush()
}

export function chunkText(
  text: string,
  maxBytes: number = DEFAULT_MAX_CHUNK_BYTES,
): ChunkedText {
  if (!Number.isInteger(maxBytes) || maxBytes <= 0) {
    throw new ApiError('invalid-request', 'Chunk size must be a positive integer.', {
      code: 'invalid-chunk-size',
    })
  }

  const { units, trailingWhitespace } = extractSentenceUnits(text)
  const chunks: TranslationChunk[] = []
  let current: { leadingWhitespace: string; text: string } | null = null

  const flush = () => {
    if (!current) return
    assertChunkBytes(current.text, maxBytes)
    chunks.push({
      index: chunks.length,
      leadingWhitespace: current.leadingWhitespace,
      text: current.text,
    })
    current = null
  }

  for (const unit of units) {
    if (utf8ByteLength(unit.text) > maxBytes) {
      flush()
      splitOversizedText(unit.text, unit.leadingWhitespace, maxBytes, chunks)
      continue
    }

    const crossesLineBoundary = /[\r\n]/u.test(unit.leadingWhitespace)
    if (current && !crossesLineBoundary) {
      const combined = `${current.text}${unit.leadingWhitespace}${unit.text}`
      if (utf8ByteLength(combined) <= maxBytes) {
        current.text = combined
        continue
      }
    }

    flush()
    current = {
      leadingWhitespace: unit.leadingWhitespace,
      text: unit.text,
    }
  }

  flush()

  return {
    chunks,
    trailingWhitespace,
  }
}

export function reconstructTranslatedText(
  chunked: ChunkedText,
  translations: readonly string[],
): string {
  if (translations.length !== chunked.chunks.length) {
    throw new ApiError(
      'invalid-request',
      'The number of translated chunks does not match the source layout.',
      { code: 'chunk-count-mismatch' },
    )
  }
  let output = ''
  for (const [index, chunk] of chunked.chunks.entries()) {
    output += chunk.leadingWhitespace
    output += translations[index] ?? ''
  }
  output += chunked.trailingWhitespace
  return output
}
