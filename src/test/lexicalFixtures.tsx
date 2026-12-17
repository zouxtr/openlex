import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseLexicalEntry, type NormalizedLexicalEntry } from '../lib/lexical/models'
import {
  mergeTranslationSubpage,
  parseWiktionaryResponse,
} from '../lib/lexical/wiktionaryParser'

export type LexicalFixtureName = 'de-gehen' | 'de-geht' | 'de-buch' | 'en-house'

const RETRIEVED_AT = '2026-12-17T00:00:00.000Z'
const cache = new Map<LexicalFixtureName, NormalizedLexicalEntry>()

function loadFixturePayload(name: string): unknown {
  return JSON.parse(
    readFileSync(
      resolve(process.cwd(), 'src/tests/fixtures/wiktionary', name),
      'utf8',
    ),
  ) as unknown
}

export function getLexicalFixture(name: LexicalFixtureName): NormalizedLexicalEntry {
  const cached = cache.get(name)
  if (cached) return cached

  let entry: NormalizedLexicalEntry
  if (name === 'de-gehen') {
    entry = parseWiktionaryResponse(loadFixturePayload('parse-gehen.json'), 'de', {
      retrievedAt: RETRIEVED_AT,
    })
  } else if (name === 'de-geht') {
    entry = parseWiktionaryResponse(loadFixturePayload('parse-geht.json'), 'de', {
      retrievedAt: RETRIEVED_AT,
    })
  } else if (name === 'de-buch') {
    entry = parseWiktionaryResponse(
      loadFixturePayload('parse-buch-german-section.json'),
      'de',
      { retrievedAt: RETRIEVED_AT },
    )
  } else {
    const main = parseWiktionaryResponse(
      loadFixturePayload('parse-house-english-section.json'),
      'en',
      { retrievedAt: RETRIEVED_AT },
    )
    entry = mergeTranslationSubpage(main, loadFixturePayload('parse-house-translations.json'))
  }
  cache.set(name, entry)
  return entry
}

export function makeArabicEntry(): NormalizedLexicalEntry {
  return parseLexicalEntry({
    title: 'كتاب',
    language: 'ar',
    script: 'Arab',
    direction: 'rtl',
    source: {
      provider: 'wiktionary',
      pageTitle: 'كتاب',
      revisionId: 42,
      url: 'https://en.wiktionary.org/w/index.php?title=%D9%83%D8%AA%D8%A7%D8%A8&oldid=42',
      retrievedAt: RETRIEVED_AT,
      license: 'CC BY-SA 4.0',
    },
    pronunciations: [],
    etymology: [],
    partsOfSpeech: [
      {
        name: 'Noun',
        senses: [
          {
            id: 'sense-1',
            definition: 'book',
            labels: [],
            examples: [],
            synonyms: [],
            antonyms: [],
            translations: [],
          },
        ],
        relations: [],
        phrases: [],
        derivedTerms: [],
        usageNotes: [],
        translationGroups: [],
      },
    ],
    inflections: [
      {
        title: 'Declension',
        lemma: 'كتاب',
        forms: ['كتاب', 'كتب'],
        tables: [
          {
            caption: 'Declension of كتاب',
            labels: [],
            rows: [
              {
                cells: [
                  { text: 'singular', header: true, colspan: 1, rowspan: 1 },
                  { text: 'plural', header: true, colspan: 1, rowspan: 1 },
                ],
              },
              {
                cells: [
                  { text: 'كتاب', header: false, colspan: 1, rowspan: 1 },
                  { text: 'كتب', header: false, colspan: 1, rowspan: 1 },
                ],
              },
            ],
          },
        ],
      },
    ],
    relations: [],
    phrases: [],
    derivedTerms: [],
  })
}
