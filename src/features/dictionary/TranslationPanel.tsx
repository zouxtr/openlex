import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import type { Language, LanguagePair } from '../../data/languages'
import { useApiProviders } from '../../app/ProviderContext'
import { Notice } from '../../components/Notice'
import { isApiError, toApiError } from '../../lib/api/errors'
import type { NormalizedLexicalEntry } from '../../lib/lexical/models'
import { lookupPath, reversePair } from './lookupPaths'
import {
  collectDictionaryTranslations,
  collectEnglishGlosses,
} from './translationEvidence'

const PANEL_HEADING_ID = 'entry-translation-heading'

function PanelHeader({ title, badge }: { title: string; badge?: string }) {
  return (
    <div className="translation-panel__header">
      <h2 id={PANEL_HEADING_ID}>{title}</h2>
      {badge ? <span className="evidence-badge">{badge}</span> : null}
    </div>
  )
}

function TermList({
  terms,
  labels,
  pair,
  target,
}: {
  terms: readonly string[]
  labels: readonly string[]
  pair: LanguagePair
  target: Language
}) {
  const reverse = reversePair(pair)
  return (
    <>
      <ul className="translation-terms">
        {terms.map((term) => (
          <li key={term}>
            <Link
              to={lookupPath(reverse, term)}
              lang={target.code}
              dir={target.direction}
            >
              {term}
            </Link>
          </li>
        ))}
      </ul>
      {labels.length > 0 ? (
        <span className="translation-group__labels">
          {labels.map((label) => (
            <span className="label-tag" key={label}>
              {label}
            </span>
          ))}
        </span>
      ) : null}
    </>
  )
}

export function DictionaryTranslationsPanel({
  entry,
  pair,
  target,
}: {
  entry: NormalizedLexicalEntry
  pair: LanguagePair
  target: Language
}) {
  const evidence = collectDictionaryTranslations(entry, target.code)

  return (
    <section className="translation-panel" aria-labelledby={PANEL_HEADING_ID}>
      <PanelHeader title="Dictionary translations" badge="Wiktionary dictionary evidence" />
      {evidence.totalTerms === 0 ? (
        <Notice tone="warning" title={`No ${target.name} dictionary translations found`}>
          This Wiktionary entry does not include {target.name} translations in the parsed
          sections. The source entry remains available below and through the source link.
        </Notice>
      ) : (
        <>
          <p className="translation-panel__note">
            Dictionary translations for <strong>{target.name}</strong> from the English
            Wiktionary entry. Matched glosses stay with their numbered sense; unmatched glosses
            are kept separate rather than merged across senses.
          </p>
          {evidence.bySense.length > 0 ? (
            <div className="translation-evidence">
              <h3>Translations by sense</h3>
              {evidence.bySense.map((item) => (
                <div className="translation-group" key={`${item.posName}-${item.senseId}`}>
                  <p className="translation-group__definition">
                    <span className="pos-abbr">{item.posName}</span> {item.definition}
                  </p>
                  <TermList
                    terms={item.terms}
                    labels={item.labels}
                    pair={pair}
                    target={target}
                  />
                </div>
              ))}
            </div>
          ) : null}
          {evidence.byGloss.length > 0 ? (
            <div className="translation-evidence">
              <h3>Unmatched gloss translations</h3>
              <p className="translation-panel__note">
                These gloss groups did not confidently match a numbered sense, so they are
                displayed separately.
              </p>
              {evidence.byGloss.map((item) => (
                <div
                  className="translation-group"
                  key={`${item.posName}-${item.gloss}`}
                >
                  <p className="translation-group__definition">
                    <span className="pos-abbr">{item.posName}</span> {item.gloss}
                  </p>
                  <TermList
                    terms={item.terms}
                    labels={item.labels}
                    pair={pair}
                    target={target}
                  />
                </div>
              ))}
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}

export function EnglishGlossPanel({ entry }: { entry: NormalizedLexicalEntry }) {
  const glosses = collectEnglishGlosses(entry)
  const shown = glosses.slice(0, 4)

  return (
    <section className="translation-panel" aria-labelledby={PANEL_HEADING_ID}>
      <PanelHeader title="English dictionary meanings" badge="Wiktionary dictionary evidence" />
      {glosses.length === 0 ? (
        <Notice tone="warning" title="No English dictionary glosses found">
          This Wiktionary entry does not include English definitions in the parsed sections.
          The source entry remains available below.
        </Notice>
      ) : (
        <>
          <p className="translation-panel__note">
            English dictionary glosses from the Wiktionary source entry. These are definitions
            rather than a curated translation list, and they are not machine translations.
          </p>
          <ol className="gloss-evidence">
            {shown.map((item) => (
              <li key={`${item.posName}-${item.senseId}`}>
                <span className="pos-abbr">{item.posName}</span>{' '}
                <span>{item.definition}</span>
              </li>
            ))}
          </ol>
          {glosses.length > shown.length ? (
            <p className="translation-panel__more">
              Showing the first {shown.length} of {glosses.length} senses. Full senses are listed
              below.
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}

export function describeTranslationFailure(error: unknown): {
  title: string
  message: string
  canRetry: boolean
} {
  const apiError = isApiError(error) ? error : toApiError(error)
  switch (apiError.kind) {
    case 'quota':
      return {
        title: 'Translation limit reached',
        message:
          'The translation provider has reached its rate or daily limit. The dictionary entry remains available below; try again later.',
        canRetry: false,
      }
    case 'network':
      return {
        title: 'Translation service unreachable',
        message:
          'The translation service could not be reached. You may be offline. The dictionary entry remains available below.',
        canRetry: true,
      }
    case 'timeout':
      return {
        title: 'Translation timed out',
        message:
          'The translation service did not respond in time. The dictionary entry remains available below.',
        canRetry: true,
      }
    case 'config':
      return {
        title: 'Translation service needs configuration',
        message:
          'The configured translation service rejected the request. The dictionary entry remains available below.',
        canRetry: false,
      }
    case 'cancelled':
      return {
        title: 'Translation was cancelled',
        message: 'The translation request was cancelled. The dictionary entry remains available below.',
        canRetry: true,
      }
    case 'provider':
    case 'http':
      return {
        title: 'Translation service error',
        message:
          'The translation service returned an error. The dictionary entry remains available below.',
        canRetry: true,
      }
    default:
      return {
        title: 'Translation unavailable',
        message:
          'A usable translation could not be retrieved. The dictionary entry remains available below.',
        canRetry: true,
      }
  }
}

export function MachineTranslationPanel({
  entryTitle,
  source,
  target,
}: {
  entryTitle: string
  source: Language
  target: Language
}) {
  const { translation } = useApiProviders()
  const query = useQuery({
    queryKey: [
      'dictionary-headword-translation',
      translation.id,
      source.code,
      target.code,
      entryTitle,
    ],
    queryFn: ({ signal }) =>
      translation.translate(entryTitle, source.code, target.code, signal),
    staleTime: 30 * 60 * 1000,
    retry: false,
  })
  const failure = query.isError ? describeTranslationFailure(query.error) : null
  const configurationError =
    query.isError && isApiError(query.error) && query.error.kind === 'config'
  const translatedText = query.data ?? ''
  const trimmedTranslation = translatedText.trim()

  return (
    <section className="translation-panel" aria-labelledby={PANEL_HEADING_ID}>
      <PanelHeader title="Machine translation" badge={translation.attribution.name} />
      <p className="translation-panel__note">
        Machine translation of the headword into <strong>{target.name}</strong>. It is shown
        separately from the Wiktionary dictionary entry below.
      </p>
      {query.isPending ? (
        <p className="translation-panel__status" role="status" aria-live="polite">
          Translating the headword with {translation.label}…
        </p>
      ) : failure ? (
        <>
          <Notice
            tone={configurationError ? 'error' : 'warning'}
            title={failure.title}
            role="alert"
          >
            <p>{failure.message}</p>
          </Notice>
          {failure.canRetry ? (
            <div className="button-row">
              <button
                type="button"
                className="wiki-button"
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                {query.isFetching ? 'Translating…' : 'Try again'}
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <p
            className="machine-translation"
            lang={target.code}
            dir={target.direction}
          >
            {trimmedTranslation ? (
              <Link
                to={lookupPath(
                  { source: target.code, target: source.code },
                  trimmedTranslation,
                )}
                lang={target.code}
                dir={target.direction}
              >
                {translatedText}
              </Link>
            ) : (
              translatedText
            )}
          </p>
          <p className="translation-provider">
            Machine translation by{' '}
            <a
              href={translation.attribution.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {translation.attribution.name}
            </a>
            . {translation.attribution.notice}
          </p>
          <p className="translation-disclaimer">
            This is a machine translation of the headword, not a dictionary sense. Wiktionary
            definitions are provided separately below.
          </p>
        </>
      )}
    </section>
  )
}

export function TranslationPanel({
  entry,
  pair,
  source,
  target,
}: {
  entry: NormalizedLexicalEntry
  pair: LanguagePair
  source: Language
  target: Language
}) {
  if (pair.source === 'en') {
    return <DictionaryTranslationsPanel entry={entry} pair={pair} target={target} />
  }
  if (pair.target === 'en') {
    return <EnglishGlossPanel entry={entry} />
  }
  return (
    <MachineTranslationPanel
      entryTitle={entry.title}
      source={source}
      target={target}
    />
  )
}
