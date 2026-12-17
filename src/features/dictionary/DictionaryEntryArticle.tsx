import { Link, useLocation } from 'react-router-dom'
import type { Language, LanguagePair } from '../../data/languages'
import { getLanguage } from '../../data/languages'
import { AudioControl } from '../../components/AudioControl'
import { BrowserSpeechButton } from '../../components/BrowserSpeechButton'
import { Notice } from '../../components/Notice'
import { PageTabs } from '../../components/PageTabs'
import { SaveItemButton } from '../../components/SaveItemButton'
import type {
  LexicalExample,
  LexicalPartOfSpeech,
  LexicalRelationType,
  LexicalSense,
  NormalizedLexicalEntry,
} from '../../lib/lexical/models'
import type { SavedItemSnapshot } from '../../lib/db/schema'
import { lookupPath, relationLookupPath, reversePair } from './lookupPaths'
import { TranslationPanel } from './TranslationPanel'

const RELATION_HEADINGS: Record<LexicalRelationType, string> = {
  synonym: 'Synonyms',
  antonym: 'Antonyms',
  hypernym: 'Hypernyms',
  hyponym: 'Hyponyms',
  derived: 'Derived terms',
  related: 'Related terms',
  'see-also': 'See also',
}

const DERIVED_TERMS_DISPLAY_LIMIT = 40

const RELATION_ORDER: readonly LexicalRelationType[] = [
  'synonym',
  'antonym',
  'hypernym',
  'hyponym',
  'related',
  'see-also',
  'derived',
]

function truncateLabel(value: string, max = 56): string {
  const normalized = value.replace(/\s+/g, ' ').trim()
  return normalized.length <= max ? normalized : `${normalized.slice(0, max - 1)}…`
}

function viewHref(
  pathname: string,
  search: string,
  hash: string,
  monolingual: boolean,
): string {
  const params = new URLSearchParams(search)
  if (monolingual) params.set('view', 'monolingual')
  else params.delete('view')
  const query = params.toString()
  return `${pathname}${query ? `?${query}` : ''}${hash}`
}

function Labels({ labels }: { labels: readonly string[] }) {
  if (labels.length === 0) return null
  return (
    <span className="label-list">
      {labels.map((label) => (
        <span className="label-tag" key={label}>
          {label}
        </span>
      ))}
    </span>
  )
}

function TermLinks({
  terms,
  pair,
  target,
}: {
  terms: readonly string[]
  pair: LanguagePair
  target: Language
}) {
  return (
    <span className="sense-translation">
      <span className="sense-translation__arrow" aria-hidden="true">
        →
      </span>
      <span className="translation-terms translation-terms--inline">
        {terms.map((term, index) => (
          <span key={term}>
            {index > 0 ? ', ' : null}
            <Link
              to={lookupPath(reversePair(pair), term)}
              lang={target.code}
              dir={target.direction}
            >
              {term}
            </Link>
          </span>
        ))}
      </span>
    </span>
  )
}

function SaveSnapshotButton({
  snapshot,
  ariaLabel,
}: {
  snapshot: SavedItemSnapshot
  ariaLabel: string
}) {
  return <SaveItemButton snapshot={snapshot} ariaLabel={ariaLabel} />
}

function PartRelations({
  part,
  pair,
  source,
}: {
  part: LexicalPartOfSpeech
  pair: LanguagePair
  source: Language
}) {
  const grouped = new Map<LexicalRelationType, typeof part.relations[number][]>()
  for (const relation of part.relations) {
    if (relation.type === 'derived') continue
    const existing = grouped.get(relation.type) ?? []
    existing.push(relation)
    grouped.set(relation.type, existing)
  }
  const hasDerived = part.derivedTerms.length > 0
  if (grouped.size === 0 && !hasDerived) return null
  const visibleDerivedTerms = part.derivedTerms.slice(0, DERIVED_TERMS_DISPLAY_LIMIT)

  return (
    <div className="relations">
      {RELATION_ORDER.map((type) => {
        const relations = grouped.get(type)
        if (!relations || relations.length === 0) return null
        return (
          <div className="relation-row" key={type}>
            <h3>{RELATION_HEADINGS[type]}</h3>
            <ul className="relation-list">
              {relations.map((relation, index) => {
                const relationLanguage = getLanguage(
                  relation.language ?? source.code,
                )
                const language = relationLanguage ?? source
                return (
                  <li key={`${relation.target}-${index}`}>
                    <Link
                      to={relationLookupPath(pair, relation.language, relation.target)}
                      lang={language.code}
                      dir={language.direction}
                    >
                      {relation.target}
                    </Link>
                    {relation.labels.length > 0 ? (
                      <>
                        {' '}
                        <Labels labels={relation.labels} />
                      </>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
      {hasDerived ? (
        <div className="relation-row">
          <h3>Derived terms</h3>
          <ul className="relation-list">
            {visibleDerivedTerms.map((term) => (
              <li key={term}>
                <Link
                  to={lookupPath(pair, term)}
                  lang={source.code}
                  dir={source.direction}
                >
                  {term}
                </Link>
              </li>
            ))}
          </ul>
          {part.derivedTerms.length > visibleDerivedTerms.length ? (
            <p className="muted-note relation-more">
              Showing the first {visibleDerivedTerms.length} of {part.derivedTerms.length}{' '}
              derived terms. The complete list is in the linked source entry.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function PartPhrases({
  entry,
  part,
  pair,
  monolingual,
}: {
  entry: NormalizedLexicalEntry
  part: LexicalPartOfSpeech
  pair: LanguagePair
  monolingual: boolean
}) {
  if (part.phrases.length === 0) return null
  return (
    <div className="part-phrases">
      <h3>Phrases</h3>
      <ul className="phrase-list">
        {part.phrases.map((phrase, index) => (
          <li key={`${phrase.text}-${index}`}>
            <div className="phrase-row">
              <span className="phrase-text">{phrase.text}</span>
              {!monolingual && phrase.translation ? (
                <span className="example-translation"> — {phrase.translation}</span>
              ) : null}
              <Labels labels={phrase.labels} />
              <SaveSnapshotButton
                ariaLabel={`Save phrase: ${truncateLabel(phrase.text)}`}
                snapshot={{
                  kind: 'phrase',
                  term: entry.title,
                  language: entry.language,
                  pair,
                  partOfSpeech: part.name,
                  text: phrase.text,
                  ...(phrase.translation ? { translation: phrase.translation } : {}),
                  labels: phrase.labels,
                  sourceUrl: entry.source.url,
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SenseItem({
  entry,
  part,
  sense,
  senseIndex,
  pair,
  source,
  target,
  monolingual,
}: {
  entry: NormalizedLexicalEntry
  part: LexicalPartOfSpeech
  sense: LexicalSense
  senseIndex: number
  pair: LanguagePair
  source: Language
  target: Language
  monolingual: boolean
}) {
  const visibleTranslations = monolingual
    ? []
    : sense.translations.filter((translation) => translation.language === target.code)
  const translatedTerms = visibleTranslations.flatMap((translation) => translation.terms)
  const translatedLabels = visibleTranslations.flatMap((translation) => translation.labels)

  return (
    <li className="sense-item" id={`sense-${sense.id}`}>
      <div className="sense-definition">
        <Labels labels={sense.labels} />
        <span className="sense-definition__text">{sense.definition}</span>
        <SaveSnapshotButton
          ariaLabel={`Save sense: ${truncateLabel(sense.definition)}`}
          snapshot={{
            kind: 'sense',
            term: entry.title,
            language: entry.language,
            pair,
            partOfSpeech: part.name,
            senseId: sense.id,
            text: sense.definition,
            labels: sense.labels,
            sourceUrl: entry.source.url,
          }}
        />
      </div>
      {translatedTerms.length > 0 ? (
        <div className="sense-translations">
          <TermLinks terms={[...new Set(translatedTerms)]} pair={pair} target={target} />
          {translatedLabels.length > 0 ? (
            <Labels labels={[...new Set(translatedLabels)]} />
          ) : null}
        </div>
      ) : null}
      {sense.examples.length > 0 ? (
        <div className="sense-examples" role="group" aria-label={`Examples for sense ${senseIndex + 1}`}>
          {sense.examples.map((example: LexicalExample, exampleIndex: number) => (
            <div className="sense-example" key={`${example.text}-${exampleIndex}`}>
              <p>
                <i lang={source.code} dir={source.direction}>
                  {example.text}
                </i>
                {!monolingual && example.translation ? (
                  <span className="example-translation"> — {example.translation}</span>
                ) : null}
              </p>
              <Labels labels={example.labels} />
              <SaveSnapshotButton
                ariaLabel={`Save example: ${truncateLabel(example.text)}`}
                snapshot={{
                  kind: 'example',
                  term: entry.title,
                  language: entry.language,
                  pair,
                  partOfSpeech: part.name,
                  senseId: sense.id,
                  text: example.text,
                  ...(example.translation ? { translation: example.translation } : {}),
                  labels: example.labels,
                  sourceUrl: entry.source.url,
                }}
              />
            </div>
          ))}
        </div>
      ) : null}
    </li>
  )
}

function PartOfSpeechSection({
  entry,
  part,
  positionIndex,
  pair,
  source,
  target,
  monolingual,
}: {
  entry: NormalizedLexicalEntry
  part: LexicalPartOfSpeech
  positionIndex: number
  pair: LanguagePair
  source: Language
  target: Language
  monolingual: boolean
}) {
  const headingId = `pos-heading-${positionIndex}`

  return (
    <section className="pos-section" aria-labelledby={headingId}>
      <div className="pos-heading-row">
        <h2 id={headingId}>{part.name}</h2>
        {part.gender || part.number ? (
          <span className="pos-grammar">
            {part.gender ? <span className="grammar-tag">{part.gender}</span> : null}
            {part.number ? <span className="grammar-tag">{part.number}</span> : null}
          </span>
        ) : null}
      </div>
      {part.usageNotes.length > 0 ? (
        <div className="usage-notes">
          <h3>Usage notes</h3>
          {part.usageNotes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      ) : null}
      {part.senses.length > 0 ? (
        <ol className="sense-list">
          {part.senses.map((sense, index) => (
            <SenseItem
              key={sense.id}
              entry={entry}
              part={part}
              sense={sense}
              senseIndex={index}
              pair={pair}
              source={source}
              target={target}
              monolingual={monolingual}
            />
          ))}
        </ol>
      ) : (
        <p className="muted-note">No structured senses were extracted for this part of speech.</p>
      )}
      <PartRelations part={part} pair={pair} source={source} />
      <PartPhrases entry={entry} part={part} pair={pair} monolingual={monolingual} />
    </section>
  )
}

function InflectionTables({
  entry,
  source,
}: {
  entry: NormalizedLexicalEntry
  source: Language
}) {
  if (entry.inflections.length === 0) return null
  return (
    <>
      {entry.inflections.map((section, index) => (
        <section
          className="inflection-section"
          key={`${section.title}-${index}`}
          aria-labelledby={`inflection-heading-${index}`}
        >
          <h2 id={`inflection-heading-${index}`}>{section.title}</h2>
          {section.tables.map((table, tableIndex) => (
            <div
              className="table-scroll"
              role="region"
              aria-label={`${section.title} table ${tableIndex + 1} for ${entry.title}`}
              tabIndex={0}
              key={`${section.title}-${tableIndex}`}
            >
              <table
                className="inflection-table"
                lang={source.code}
                dir={source.direction}
              >
                {table.caption ? <caption>{table.caption}</caption> : null}
                <tbody>
                  {table.rows.map((row, rowIndex) => (
                    <tr key={`row-${rowIndex}`}>
                      {row.cells.map((cell, cellIndex) =>
                        cell.header ? (
                          <th
                            key={`cell-${cellIndex}`}
                            scope="row"
                            colSpan={cell.colspan > 1 ? cell.colspan : undefined}
                            rowSpan={cell.rowspan > 1 ? cell.rowspan : undefined}
                          >
                            {cell.text}
                          </th>
                        ) : (
                          <td
                            key={`cell-${cellIndex}`}
                            colSpan={cell.colspan > 1 ? cell.colspan : undefined}
                            rowSpan={cell.rowspan > 1 ? cell.rowspan : undefined}
                          >
                            {cell.text}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </section>
      ))}
    </>
  )
}

function PronunciationBlock({
  entry,
  source,
}: {
  entry: NormalizedLexicalEntry
  source: Language
}) {
  const ipaEntries = entry.pronunciations.filter(
    (pronunciation) => pronunciation.ipa,
  )
  const audioRefs = entry.pronunciations.flatMap(
    (pronunciation) => pronunciation.audio,
  )
  if (ipaEntries.length === 0 && audioRefs.length === 0) return null

  return (
    <div className="entry-pronunciation" role="group" aria-label="Pronunciation">
      <span className="entry-pronunciation__label">Pronunciation</span>
      <span className="entry-pronunciation__values">
        {ipaEntries.map((pronunciation, index) => (
          <span className="pronunciation-value" key={`${pronunciation.ipa}-${index}`}>
            <span className="IPA">{pronunciation.ipa}</span>
            {pronunciation.labels.length > 0 ? (
              <span className="pronunciation-label">
                ({pronunciation.labels.join(', ')})
              </span>
            ) : null}
          </span>
        ))}
      </span>
      {audioRefs.length > 0 ? (
        <AudioControl audio={audioRefs} />
      ) : (
        <BrowserSpeechButton text={entry.title} language={source} />
      )}
    </div>
  )
}

function SourceAttribution({ entry }: { entry: NormalizedLexicalEntry }) {
  return (
    <footer className="entry-source">
      <p>
        Text adapted from{' '}
        <a
          href={entry.source.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          the Wiktionary entry “{entry.source.pageTitle}”
        </a>
        {entry.source.revisionId ? ` (revision ${entry.source.revisionId})` : ''}, available
        under{' '}
        <a
          href="https://creativecommons.org/licenses/by-sa/4.0/"
          target="_blank"
          rel="noopener noreferrer"
        >
          CC BY-SA 4.0
        </a>
        .
      </p>
      <p>
        OpenLex normalizes and displays Wiktionary content. It is independent and not affiliated
        with PONS or Wikimedia.
      </p>
    </footer>
  )
}

export interface DictionaryEntryArticleProps {
  readonly entry: NormalizedLexicalEntry
  readonly pair: LanguagePair
  readonly source: Language
  readonly target: Language
  readonly monolingual: boolean
}

export function DictionaryEntryArticle({
  entry,
  pair,
  source,
  target,
  monolingual,
}: DictionaryEntryArticleProps) {
  const location = useLocation()
  const positionNames = [
    ...new Set(entry.partsOfSpeech.map((part) => part.name)),
  ]
  const posPhraseTexts = new Set(
    entry.partsOfSpeech.flatMap((part) => part.phrases.map((phrase) => phrase.text)),
  )
  const extraEntryPhrases = entry.phrases.filter(
    (phrase) => !posPhraseTexts.has(phrase.text),
  )

  return (
    <article className="wiki-page dictionary-entry">
      <PageTabs active="dictionary" />
      <div className="entry-toolbar">
        <div className="view-switch" role="group" aria-label="Entry view">
          <Link
            to={viewHref(location.pathname, location.search, location.hash, false)}
            className={monolingual ? 'view-switch__option' : 'view-switch__option is-active'}
            aria-current={monolingual ? undefined : 'page'}
          >
            Bilingual
          </Link>
          <Link
            to={viewHref(location.pathname, location.search, location.hash, true)}
            className={monolingual ? 'view-switch__option is-active' : 'view-switch__option'}
            aria-current={monolingual ? 'page' : undefined}
          >
            Monolingual
          </Link>
        </div>
      </div>

      <header className="entry-header">
        <div className="entry-title-row">
          <h1
            className="page-title entry-title"
            lang={source.code}
            dir={source.direction}
          >
            {entry.title}
          </h1>
          <span className="entry-language-tag">
            {source.name}
            {positionNames.length > 0 ? ` · ${positionNames.join(', ')}` : ''}
          </span>
        </div>
        <PronunciationBlock entry={entry} source={source} />
      </header>

      {entry.formOf ? (
        <Notice tone="info" title="Word form">
          This entry is a form of{' '}
          <Link
            to={lookupPath(pair, entry.formOf.lemma)}
            lang={source.code}
            dir={source.direction}
          >
            {entry.formOf.lemma}
          </Link>
          {entry.formOf.forms.length > 0 ? (
            <> — {entry.formOf.forms.join('; ')}</>
          ) : null}
          .
        </Notice>
      ) : null}

      {monolingual ? (
        <Notice tone="info" title="Monolingual view">
          Only the {source.name} source entry is shown. This view is adapted from Wiktionary,
          not PONS's learner's dictionary and not an official spelling authority. Examples show
          no translations in this mode.
        </Notice>
      ) : (
        <TranslationPanel
          entry={entry}
          pair={pair}
          source={source}
          target={target}
        />
      )}

      {entry.partsOfSpeech.length === 0 ? (
        <Notice
          tone="warning"
          title={
            entry.fallbackSections?.length
              ? 'Structured senses were not available'
              : 'No structured dictionary content was extracted'
          }
        >
          The importer could not identify structured senses for this language section. The
          original Wiktionary entry remains available through the source link below.
        </Notice>
      ) : null}

      {entry.etymology.length > 0 ? (
        <section className="entry-etymology" aria-labelledby="etymology-heading">
          <h2 id="etymology-heading">Etymology</h2>
          {entry.etymology.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ) : null}

      {entry.partsOfSpeech.map((part, positionIndex) => (
        <PartOfSpeechSection
          key={`${part.name}-${positionIndex}`}
          entry={entry}
          part={part}
          positionIndex={positionIndex}
          pair={pair}
          source={source}
          target={target}
          monolingual={monolingual}
        />
      ))}

      {extraEntryPhrases.length > 0 ? (
        <section className="extra-phrases" aria-labelledby="extra-phrases-heading">
          <h2 id="extra-phrases-heading">Phrases</h2>
          <ul className="phrase-list">
            {extraEntryPhrases.map((phrase, index) => (
              <li key={`${phrase.text}-${index}`}>
                <div className="phrase-row">
                  <span className="phrase-text">{phrase.text}</span>
                  {!monolingual && phrase.translation ? (
                    <span className="example-translation">
                      {' '}
                      — {phrase.translation}
                    </span>
                  ) : null}
                  <Labels labels={phrase.labels} />
                  <SaveSnapshotButton
                    ariaLabel={`Save phrase: ${truncateLabel(phrase.text)}`}
                    snapshot={{
                      kind: 'phrase',
                      term: entry.title,
                      language: entry.language,
                      pair,
                      text: phrase.text,
                      ...(phrase.translation
                        ? { translation: phrase.translation }
                        : {}),
                      labels: phrase.labels,
                      sourceUrl: entry.source.url,
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <InflectionTables entry={entry} source={source} />

      {entry.fallbackSections && entry.fallbackSections.length > 0 ? (
        <section
          className="fallback-content"
          aria-labelledby="additional-content-heading"
        >
          <h2 id="additional-content-heading">Additional content from Wiktionary</h2>
          {entry.fallbackSections.map((section, index) => (
            <section key={`${section.title}-${index}`}>
              <h3>{section.title}</h3>
              {section.text.map((line, lineIndex) => (
                <p key={`${line}-${lineIndex}`}>{line}</p>
              ))}
            </section>
          ))}
        </section>
      ) : null}

      <SourceAttribution entry={entry} />
    </article>
  )
}
