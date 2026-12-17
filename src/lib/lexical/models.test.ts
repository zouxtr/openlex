import { describe, expect, it } from 'vitest'
import { parseLexicalEntry, type NormalizedLexicalEntry } from './models'

function validEntry(): NormalizedLexicalEntry {
  return {
    title: 'Haus',
    language: 'de',
    script: 'Latn',
    direction: 'ltr',
    source: {
      provider: 'wiktionary',
      pageTitle: 'Haus',
      revisionId: 123,
      url: 'https://en.wiktionary.org/w/index.php?title=Haus&oldid=123',
      retrievedAt: '2026-12-17T00:00:00.000Z',
      license: 'CC BY-SA 4.0',
    },
    pronunciations: [
      {
        ipa: 'haʊs',
        labels: ['standard'],
        audio: [
          {
            kind: 'audio',
            url: 'https://upload.wikimedia.org/wikipedia/commons/example.ogg',
            title: 'De-Haus.ogg',
            mimeType: 'audio/ogg',
            provider: 'wikimedia',
          },
        ],
      },
    ],
    etymology: ['From Middle High German hūs.'],
    partsOfSpeech: [
      {
        name: 'Noun',
        gender: 'neuter',
        number: 'singular',
        senses: [
          {
            id: 'sense-1',
            definition: 'house',
            labels: ['architecture'],
            examples: [
              {
                text: 'Das Haus ist groß.',
                translation: 'The house is big.',
                labels: [],
                reference: 'Example reference',
              },
            ],
            synonyms: ['Gebäude'],
            antonyms: [],
            translations: [
              {
                language: 'en',
                terms: ['house', 'building'],
                labels: [],
                source: 'dictionary',
              },
            ],
          },
        ],
        relations: [
          { type: 'synonym', target: 'Gebäude', language: 'de', labels: [] },
        ],
        phrases: [{ text: 'nach Hause', labels: [] }],
        derivedTerms: ['Haushalt'],
        usageNotes: ['A neuter noun.'],
        translationGroups: [
          {
            gloss: 'house',
            senseId: 'sense-1',
            translations: [
              {
                language: 'de',
                terms: ['Haus'],
                labels: [],
                source: 'dictionary',
              },
            ],
          },
        ],
      },
    ],
    inflections: [
      {
        title: 'Declension',
        lemma: 'Haus',
        forms: ['Haus', 'Häuser'],
        tables: [
          {
            caption: 'Declension of Haus',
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
                  { text: 'Haus', header: false, colspan: 1, rowspan: 1 },
                  { text: '', header: false, colspan: 1, rowspan: 1 },
                ],
              },
            ],
          },
        ],
      },
    ],
    relations: [
      { type: 'related', target: 'Häuschen', language: 'de', labels: [] },
    ],
    phrases: [{ text: 'nach Hause', labels: [] }],
    derivedTerms: ['Haushalt'],
    formOf: { lemma: 'Haus', forms: ['plural'] },
    translationSubpage: 'Haus/translations',
    fallbackSections: [{ title: 'See also', text: ['Häuschen'] }],
  }
}

describe('normalized lexical model', () => {
  it('accepts a complete normalized entry and preserves all fields', () => {
    const entry = validEntry()
    expect(parseLexicalEntry(entry)).toEqual(entry)
    expect(JSON.parse(JSON.stringify(entry))).toEqual(entry)
    expect(JSON.stringify(entry)).not.toMatch(/<[a-z][^>]*>/i)
  })

  it('rejects unknown top-level and nested fields', () => {
    const withTopLevel = { ...validEntry(), rawHtml: '<p>do not store</p>' }
    expect(parseLexicalEntry.bind(null, withTopLevel)).toThrow()

    const withNested = validEntry()
    const mutated = {
      ...withNested,
      source: { ...withNested.source, unexpected: true },
    }
    expect(() => parseLexicalEntry(mutated)).toThrow()

    const badCell = validEntry()
    const firstRow = badCell.inflections[0]!.tables[0]!.rows[0]!
    const mutatedCell = {
      ...badCell,
      inflections: [
        {
          ...badCell.inflections[0]!,
          tables: [
            {
              ...badCell.inflections[0]!.tables[0]!,
              rows: [
                {
                  cells: [{ ...firstRow.cells[0]!, extra: 'nope' }],
                },
              ],
            },
          ],
        },
      ],
    }
    expect(() => parseLexicalEntry(mutatedCell)).toThrow()
  })

  it('rejects unknown languages, bad directions and unreliable source data', () => {
    expect(() => parseLexicalEntry({ ...validEntry(), language: 'xx' })).toThrow()
    expect(() => parseLexicalEntry({ ...validEntry(), direction: 'up' })).toThrow()
    expect(() =>
      parseLexicalEntry({
        ...validEntry(),
        source: { ...validEntry().source, provider: 'pons' },
      }),
    ).toThrow()
    expect(() =>
      parseLexicalEntry({
        ...validEntry(),
        source: { ...validEntry().source, url: 'not a url' },
      }),
    ).toThrow()
  })

  it('rejects untrusted media and empty definitions, while accepting empty table cells', () => {
    const mediaEntry = validEntry()
    const badMedia = {
      ...mediaEntry,
      pronunciations: [
        {
          ...mediaEntry.pronunciations[0]!,
          audio: [
            {
              kind: 'audio',
              url: 'https://evil.example/audio.ogg',
            },
          ],
        },
      ],
    }
    expect(() => parseLexicalEntry(badMedia)).toThrow()

    const dataMedia = {
      ...validEntry(),
      pronunciations: [
        {
          ipa: 'haʊs',
          labels: [],
          audio: [{ kind: 'image', url: 'data:image/png;base64,AAAA' }],
        },
      ],
    }
    expect(() => parseLexicalEntry(dataMedia)).toThrow()

    const emptyDefinition = validEntry()
    const badSenses = {
      ...emptyDefinition,
      partsOfSpeech: [
        {
          ...emptyDefinition.partsOfSpeech[0]!,
          senses: [{ ...emptyDefinition.partsOfSpeech[0]!.senses[0]!, definition: '   ' }],
        },
      ],
    }
    expect(() => parseLexicalEntry(badSenses)).toThrow()

    expect(parseLexicalEntry(validEntry()).inflections[0]?.tables[0]?.rows[1]?.cells[1]?.text).toBe(
      '',
    )
  })

  it('requires a pronunciation to include IPA or audio', () => {
    const emptyPronunciation = {
      ...validEntry(),
      pronunciations: [{ labels: [], audio: [] }],
    }
    expect(() => parseLexicalEntry(emptyPronunciation)).toThrow()
  })

  it('rejects non-dictionary translation sources in sense translations', () => {
    const entry = validEntry()
    const bad = {
      ...entry,
      partsOfSpeech: [
        {
          ...entry.partsOfSpeech[0]!,
          senses: [
            {
              ...entry.partsOfSpeech[0]!.senses[0]!,
              translations: [
                {
                  language: 'en',
                  terms: ['house'],
                  labels: [],
                  source: 'machine',
                },
              ],
            },
          ],
        },
      ],
    }
    expect(() => parseLexicalEntry(bad)).toThrow()
  })
})
