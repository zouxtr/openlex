import { describe, expect, it } from 'vitest'
import { utf8ByteLength } from './bytes'
import { chunkText, reconstructTranslatedText } from './chunking'

function identityTranslate(chunks: readonly { text: string }[]) {
  return chunks.map((chunk) => chunk.text)
}

describe('UTF-8-aware chunking', () => {
  it('splits at sentence boundaries up to the maximum byte size and rebuilds exactly', () => {
    const first = 'This is the first sentence with enough words to stand alone. '
    const second = 'This is the second sentence and it includes emoji 😀 and accents é. '
    const text = `${first}${second}${'Ünïcödé sentence here. '.repeat(14)}`
    const chunked = chunkText(text, 120)

    expect(chunked.chunks.length).toBeGreaterThan(2)
    for (const chunk of chunked.chunks) {
      expect(chunk.text.length).toBeGreaterThan(0)
      expect(utf8ByteLength(chunk.text)).toBeLessThanOrEqual(120)
    }
    expect(chunked.trailingWhitespace).toBe(' ')
    const translations = identityTranslate(chunked.chunks)
    expect(reconstructTranslatedText(chunked, translations)).toBe(text)
  })

  it('preserves leading, internal, trailing, CRLF and multi-line whitespace exactly', () => {
    const text =
      '  \tHello there.  Next sentence!\r\n\r\nThird line…\n  Fourth line with  two spaces.   \n'
    const chunked = chunkText(text, 18)
    for (const chunk of chunked.chunks) {
      expect(utf8ByteLength(chunk.text)).toBeLessThanOrEqual(18)
    }
    expect(chunked.chunks.length).toBeGreaterThan(4)
    expect(reconstructTranslatedText(chunked, identityTranslate(chunked.chunks))).toBe(text)
  })

  it('splits oversized sentences at word boundaries without cutting UTF-8 scalars', () => {
    const sentence = `${'Münchener Wörterbuchseite '.repeat(18)}Ende.`
    const chunked = chunkText(sentence, 60)
    expect(chunked.chunks.length).toBeGreaterThan(3)
    for (const chunk of chunked.chunks) {
      expect(utf8ByteLength(chunk.text)).toBeLessThanOrEqual(60)
      expect(chunk.text).not.toMatch(/\s$/u)
      expect(chunk.text).not.toMatch(/^\s/u)
    }
    expect(reconstructTranslatedText(chunked, identityTranslate(chunked.chunks))).toBe(sentence)
  })

  it('splits a single oversized word at grapheme boundaries and preserves emoji', () => {
    const text = `Start ${'😀'.repeat(260)} end.`
    const chunked = chunkText(text, 100)
    for (const chunk of chunked.chunks) {
      expect(utf8ByteLength(chunk.text)).toBeLessThanOrEqual(100)
      expect(chunk.text).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/u)
      expect(chunk.text).not.toMatch(/(?<![\ud800-\udbff])[\udc00-\udfff]/u)
    }
    expect(reconstructTranslatedText(chunked, identityTranslate(chunked.chunks))).toBe(text)
  })

  it('keeps multi-codepoint grapheme clusters together when splitting huge tokens', () => {
    const family = '👩‍👩‍👧‍👦'
    const text = family.repeat(6)
    const chunked = chunkText(text, 60)
    expect(chunked.chunks.length).toBeGreaterThan(1)
    for (const chunk of chunked.chunks) {
      expect(utf8ByteLength(chunk.text)).toBeLessThanOrEqual(60)
      expect(chunk.text.split(family).join('')).toBe('')
    }
    expect(reconstructTranslatedText(chunked, identityTranslate(chunked.chunks))).toBe(text)
  })

  it('reconstructs exact layout while allowing translated chunk text to differ', () => {
    const chunked = chunkText('  Hello world.\n\nGoodbye world!  ', 16)
    expect(chunked.chunks.map((chunk) => chunk.text)).toEqual(['Hello world.', 'Goodbye world!'])
    expect(chunked.chunks[0]?.leadingWhitespace).toBe('  ')
    expect(chunked.chunks[1]?.leadingWhitespace).toBe('\n\n')
    expect(chunked.trailingWhitespace).toBe('  ')
    expect(reconstructTranslatedText(chunked, ['Bonjour le monde.', 'Au revoir le monde !'])).toBe(
      '  Bonjour le monde.\n\nAu revoir le monde !  ',
    )
  })

  it('handles RTL and punctuation without losing characters', () => {
    const text = '  مرحبا بالعالم!  كيف حالك؟\n\nこんにちは。元気ですか？  '
    const chunked = chunkText(text, 16)
    for (const chunk of chunked.chunks) {
      expect(utf8ByteLength(chunk.text)).toBeLessThanOrEqual(16)
    }
    expect(reconstructTranslatedText(chunked, identityTranslate(chunked.chunks))).toBe(text)
  })

  it('rejects invalid chunk sizes and impossible single-grapheme limits', () => {
    expect(() => chunkText('Hello', 0)).toThrow(expect.objectContaining({ kind: 'invalid-request' }))
    expect(() => chunkText('Hello', 1.5)).toThrow(
      expect.objectContaining({ kind: 'invalid-request' }),
    )
    expect(() => chunkText('😀', 3)).toThrow(
      expect.objectContaining({ code: 'chunk-too-small' }),
    )
  })

  it('rejects reconstruction when the translation count does not match', () => {
    const chunked = chunkText('One. Two.', 4)
    expect(chunked.chunks).toHaveLength(2)
    expect(() => reconstructTranslatedText(chunked, ['Uno.'])).toThrow(
      expect.objectContaining({ code: 'chunk-count-mismatch' }),
    )
  })
})
