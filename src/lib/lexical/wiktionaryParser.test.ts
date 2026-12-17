import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/errors'
import type { LanguageCode } from '../../data/languages'
import { isTrustedWikimediaMediaUrl } from './sanitize'
import { mergeTranslationSubpage, parseWiktionaryResponse } from './wiktionaryParser'
import { parseLexicalEntry } from './models'

function loadFixture(name: string): unknown {
  const text = readFileSync(
    resolve(process.cwd(), 'src/tests/fixtures/wiktionary', name),
    'utf8',
  )
  return JSON.parse(text) as unknown
}

function expectApiError(
  callback: () => unknown,
  expected: { kind: string; code?: string },
): void {
  try {
    callback()
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject(expected)
    return
  }
  throw new Error('Expected the parser to throw an ApiError.')
}

describe('Wiktionary fixture parsing', () => {
  const retrievedAt = '2026-12-17T00:00:00.000Z'

  it('extracts a direct German entry with senses, examples, audio/IPA, relations and conjugation', () => {
    const entry = parseWiktionaryResponse(loadFixture('parse-gehen.json'), 'de', {
      retrievedAt,
    })

    expect(entry.title).toBe('gehen')
    expect(entry.language).toBe('de')
    expect(entry.script).toBe('Latn')
    expect(entry.direction).toBe('ltr')
    expect(entry.source).toMatchObject({
      provider: 'wiktionary',
      pageTitle: 'gehen',
      revisionId: 93122342,
      license: 'CC BY-SA 4.0',
      retrievedAt,
    })
    expect(entry.source.url).toContain('oldid=93122342')

    expect(entry.etymology.join(' ')).toContain('Middle High German')
    expect(
      entry.pronunciations.some((pronunciation) => pronunciation.ipa?.includes('ɡeːən')),
    ).toBe(true)
    for (const pronunciation of entry.pronunciations) {
      for (const audio of pronunciation.audio) {
        expect(isTrustedWikimediaMediaUrl(audio.url)).toBe(true)
      }
    }

    const verb = entry.partsOfSpeech.find((part) => part.name === 'Verb')
    expect(verb).toBeDefined()
    expect(verb!.senses.length).toBeGreaterThanOrEqual(1)
    const firstSense = verb!.senses[0]!
    expect(firstSense.id).toBe('sense-1')
    expect(firstSense.definition.toLowerCase()).toContain('go')
    expect(firstSense.labels).toContain('intransitive')
    expect(firstSense.examples.length).toBeGreaterThanOrEqual(2)
    expect(firstSense.examples[0]?.text).toContain('Lass uns beide')
    expect(firstSense.examples[0]?.translation).toContain('walk')
    expect(firstSense.translations).toEqual([])

    expect(verb!.usageNotes.length).toBeGreaterThan(0)
    expect(verb!.derivedTerms).toContain('abgehen')
    expect(entry.derivedTerms).toContain('abgehen')
    const antonymTargets = verb!.relations
      .filter((relation) => relation.type === 'antonym')
      .map((relation) => relation.target)
    expect(antonymTargets).toContain('kommen')
    expect(
      verb!.relations.some(
        (relation) => relation.type === 'related' && relation.target === 'gehts',
      ),
    ).toBe(true)

    expect(entry.inflections).toHaveLength(1)
    const conjugation = entry.inflections[0]!
    expect(conjugation.title).toBe('Conjugation')
    expect(conjugation.tables.length).toBeGreaterThan(0)
    expect(conjugation.tables[0]?.caption).toContain('Conjugation of')
    expect(conjugation.tables[0]?.rows.length).toBeGreaterThan(3)
    expect(conjugation.forms).toContain('gehen')

    expect(entry.formOf).toBeUndefined()
    expect(parseLexicalEntry(entry)).toEqual(entry)
    expect(JSON.stringify(entry)).not.toMatch(/<(?:div|span|ol|li|table|tr|td|th|a)\b/i)
  })

  it('selects the requested language, follows form-of senses and extracts trusted audio', () => {
    const entry = parseWiktionaryResponse(loadFixture('parse-geht.json'), 'de', {
      retrievedAt,
    })

    expect(entry.title).toBe('geht')
    expect(entry.language).toBe('de')
    expect(entry.formOf).toEqual({
      lemma: 'gehen',
      forms: expect.arrayContaining([
        expect.stringContaining('present'),
        expect.stringContaining('imperative'),
      ]),
    })
    expect(entry.formOf?.forms.length).toBeGreaterThanOrEqual(3)

    const verb = entry.partsOfSpeech.find((part) => part.name === 'Verb')
    expect(verb).toBeDefined()
    expect(verb!.senses.length).toBe(1)
    expect(verb!.senses[0]?.definition).toContain('inflection of gehen')
    expect(
      entry.pronunciations.some((pronunciation) => pronunciation.ipa?.includes('ɡeːt')),
    ).toBe(true)

    const audio = entry.pronunciations.flatMap((pronunciation) => pronunciation.audio)
    expect(audio.length).toBeGreaterThanOrEqual(1)
    for (const media of audio) {
      expect(media.kind).toBe('audio')
      expect(isTrustedWikimediaMediaUrl(media.url)).toBe(true)
      expect(media.url).toContain('upload.wikimedia.org')
    }
    expect(audio.some((media) => media.mimeType === 'audio/mpeg')).toBe(true)
    expect(parseLexicalEntry(entry)).toEqual(entry)
  })

  it('throws a useful not-found error when the page exists but lacks the language section', () => {
    const payload = loadFixture('parse-gehen.json')
    expectApiError(() => parseWiktionaryResponse(payload, 'fr'), {
      kind: 'not-found',
      code: 'missing-language-section',
    })
  })

  it('throws not-found for a missing page API error and invalid-response for malformed payloads', () => {
    expectApiError(
      () =>
        parseWiktionaryResponse(
          {
            error: {
              code: 'missingtitle',
              info: 'The page you specified does not exist.',
            },
          },
          'de',
        ),
      { kind: 'not-found', code: 'missingtitle' },
    )

    expectApiError(() => parseWiktionaryResponse({ unexpected: true }, 'de'), {
      kind: 'invalid-response',
    })
    expectApiError(
      () =>
        parseWiktionaryResponse(
          { parse: { title: 'Broken', revid: 1, text: {} } },
          'de',
        ),
      { kind: 'invalid-response' },
    )
    expectApiError(
      () => parseWiktionaryResponse(loadFixture('parse-gehen.json'), 'xx' as LanguageCode),
      { kind: 'invalid-request' },
    )
  })

  it('does not parse or leak the other language section on a multi-language page', () => {
    const payload = loadFixture('parse-geht.json') as {
      parse: { text: { '*': string } }
    }
    const html = payload.parse.text['*']
    expect(html).toContain('Bavarian')
    expect(html).toContain('German')

    const entry = parseWiktionaryResponse(payload, 'de')
    expect(entry.formOf?.lemma).toBe('gehen')
    expect(entry.partsOfSpeech[0]?.senses[0]?.definition).not.toContain('to talk')
  })

  it('extracts noun gender from headword markup', () => {
    const entry = parseWiktionaryResponse(
      loadFixture('parse-buch-german-section.json'),
      'de',
      { retrievedAt },
    )
    expect(entry.title).toBe('Buch')
    const noun = entry.partsOfSpeech.find((part) => part.name === 'Noun')
    expect(noun).toBeDefined()
    expect(noun!.gender).toBe('neuter')
    expect(noun!.senses.length).toBeGreaterThan(0)
    expect(parseLexicalEntry(entry)).toEqual(entry)
  })

  it('separates terms from transliterations at line breaks inside inflection tables', () => {
    const entry = parseWiktionaryResponse(
      loadFixture('parse-kon-bulgarian-section.json'),
      'bg',
      { retrievedAt },
    )
    expect(entry.title).toBe('кон')
    expect(entry.language).toBe('bg')
    const noun = entry.partsOfSpeech.find((part) => part.name === 'Noun')
    expect(noun).toBeDefined()
    const declension = entry.inflections.find((section) => section.title === 'Declension')
    expect(declension).toBeDefined()
    const cellTexts = declension!.tables.flatMap((table) =>
      table.rows.flatMap((row) => row.cells.map((cell) => cell.text)),
    )
    expect(cellTexts).toContain('кон kon')
    expect(cellTexts.some((text) => /конkon/.test(text))).toBe(false)
    expect(cellTexts.some((text) => /kónjat/.test(text) && /\s/.test(text.trim()))).toBe(true)
    expect(cellTexts).toContain('ко́нят kónjat')
    expect(parseLexicalEntry(entry)).toEqual(entry)
  })

  it('parses inline English translation tables and keeps fallback sections as plain text', () => {
    const entry = parseWiktionaryResponse(
      loadFixture('parse-house-english-section.json'),
      'en',
      { retrievedAt },
    )

    expect(entry.title).toBe('house')
    expect(entry.language).toBe('en')
    expect(entry.translationSubpage).toBe('house/translations')
    expect(entry.fallbackSections).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ title: 'Alternative forms' }),
      ]),
    )
    expect(JSON.stringify(entry.fallbackSections)).not.toMatch(/<[a-z][^>]*>/i)

    const noun = entry.partsOfSpeech.find((part) => part.name === 'Noun')
    expect(noun).toBeDefined()
    expect(noun!.senses.length).toBeGreaterThan(5)
    expect(noun!.senses[0]?.definition).toContain('abode of human beings')

    const verb = entry.partsOfSpeech.find((part) => part.name === 'Verb')
    expect(verb).toBeDefined()
    const admitGroup = verb!.translationGroups.find(
      (group) => group.gloss === 'admit to residence',
    )
    expect(admitGroup).toBeDefined()
    expect(admitGroup!.senseId).toBeDefined()
    expect(
      admitGroup!.translations.find((translation) => translation.language === 'de')?.terms,
    ).toEqual(expect.arrayContaining(['unterbringen', 'beherbergen']))
    expect(
      admitGroup!.translations.find((translation) => translation.language === 'es')?.terms,
    ).toEqual(expect.arrayContaining(['alojar', 'hospedar', 'albergar']))

    const matchedSense = verb!.senses.find((sense) => sense.id === admitGroup!.senseId)
    expect(matchedSense).toBeDefined()
    expect(
      matchedSense!.translations.find((translation) => translation.language === 'de')?.terms,
    ).toEqual(expect.arrayContaining(['unterbringen', 'beherbergen']))
    expect(parseLexicalEntry(entry)).toEqual(entry)
  })

  it('merges the translations subpage by part of speech and language without cross-sense guessing', () => {
    const main = parseWiktionaryResponse(
      loadFixture('parse-house-english-section.json'),
      'en',
      { retrievedAt },
    )
    const merged = mergeTranslationSubpage(main, loadFixture('parse-house-translations.json'))

    const noun = merged.partsOfSpeech.find(
      (part) =>
        part.name === 'Noun' &&
        part.senses.some((sense) => sense.definition.includes('abode of human beings')),
    )
    expect(noun).toBeDefined()
    const humanAbode = noun!.translationGroups.find((group) => group.gloss === 'human abode')
    expect(humanAbode).toBeDefined()
    expect(humanAbode!.senseId).toBeDefined()
    expect(
      humanAbode!.translations.find((translation) => translation.language === 'de')?.terms,
    ).toEqual(['Haus'])
    expect(
      humanAbode!.translations.find((translation) => translation.language === 'es')?.terms,
    ).toEqual(expect.arrayContaining(['casa', 'casalicio']))

    const matchedSense = noun!.senses.find((sense) => sense.id === humanAbode!.senseId)
    expect(matchedSense).toBeDefined()
    expect(
      matchedSense!.translations.find((translation) => translation.language === 'de')?.terms,
    ).toContain('Haus')

    const dynasty = noun!.translationGroups.find(
      (group) => group.gloss === 'dynasty, familiar descendance',
    )
    expect(dynasty).toBeDefined()
    expect(dynasty!.senseId).toBeUndefined()
    expect(
      dynasty!.translations.find((translation) => translation.language === 'de')?.terms,
    ).toEqual(['Haus'])

    const theatre = noun!.translationGroups.find((group) => group.gloss === 'theatre')
    expect(theatre).toBeDefined()
    expect(theatre!.senseId).toBeUndefined()
    expect(
      theatre!.translations.find((translation) => translation.language === 'es')?.terms,
    ).toEqual(['teatro'])
    expect(
      noun!.senses.flatMap((sense) =>
        sense.translations.flatMap((translation) => translation.terms),
      ),
    ).not.toContain('teatro')

    expect(
      merged.partsOfSpeech
        .filter((part) => part.name === 'Noun')
        .flatMap((part) => part.translationGroups)
        .filter((group) => group.gloss === 'human abode'),
    ).toHaveLength(1)
    expect(parseLexicalEntry(merged)).toEqual(merged)
  })
})
