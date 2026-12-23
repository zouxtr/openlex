import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ConfirmAction } from '../../components/ConfirmAction'
import { Notice } from '../../components/Notice'
import { PageTabs } from '../../components/PageTabs'
import { getLanguage, pairToSlug, type LanguagePair } from '../../data/languages'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import { clearHistoryData } from '../../lib/db/localData'
import {
  deleteLookupHistory,
  listLookupHistory,
} from '../../lib/db/lookupHistory'
import {
  deleteTranslationHistory,
  listTranslationHistory,
} from '../../lib/db/translationHistory'
import type {
  LookupHistoryRecord,
  TranslationHistoryRecord,
} from '../../lib/db/schema'
import { lookupPath } from '../dictionary/lookupPaths'

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp)
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date)
  } catch {
    return date.toLocaleString()
  }
}

function truncateText(text: string, max = 72): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  return normalized.length <= max ? normalized : `${normalized.slice(0, max - 1)}…`
}

function PairNames({ pair }: { readonly pair: LanguagePair }) {
  const source = getLanguage(pair.source)
  const target = getLanguage(pair.target)
  if (!source || !target) return <>{pair.source} → {pair.target}</>
  return (
    <>
      <span lang={source.code} dir={source.direction}>
        {source.name}
      </span>
      <span aria-hidden="true"> → </span>
      <span lang={target.code} dir={target.direction}>
        {target.name}
      </span>
    </>
  )
}

export function RecentPage() {
  useDocumentTitle('Recent lookups')
  const [lookups, setLookups] = useState<LookupHistoryRecord[]>([])
  const [translations, setTranslations] = useState<TranslationHistoryRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  const reload = useCallback(async () => {
    try {
      const [nextLookups, nextTranslations] = await Promise.all([
        listLookupHistory(),
        listTranslationHistory(),
      ])
      setLookups(nextLookups)
      setTranslations(nextTranslations)
      setError('')
    } catch {
      setError('Recent history could not be loaded from this browser.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const handleClearHistory = async () => {
    setStatus('')
    const result = await clearHistoryData()
    setStatus(
      `Cleared history: removed ${result.lookupHistory} dictionary ${
        result.lookupHistory === 1 ? 'lookup' : 'lookups'
      } and ${result.translationHistory} text ${
        result.translationHistory === 1 ? 'translation' : 'translations'
      }. Saved words, collections, preferences and cached responses were kept.`,
    )
    await reload()
  }

  const handleDeleteLookup = async (record: LookupHistoryRecord) => {
    setStatus('')
    await deleteLookupHistory(record.id)
    setStatus(`Deleted dictionary lookup “${record.term}” from history.`)
    await reload()
  }

  const handleDeleteTranslation = async (record: TranslationHistoryRecord) => {
    setStatus('')
    await deleteTranslationHistory(record.id)
    setStatus(`Deleted text translation history entry for “${truncateText(record.sourceText, 32)}”.`)
    await reload()
  }

  const hasHistory = lookups.length > 0 || translations.length > 0

  return (
    <article className="wiki-page history-page">
      <PageTabs />
      <header className="page-header">
        <h1 className="page-title">Recent lookups</h1>
        <p className="page-lede">
          Successful dictionary lookups and successful text translations recorded only in this
          browser. Opening a lookup performs a fresh dictionary request; deleting or clearing
          history never touches saved words, collections, preferences or cached responses.
        </p>
      </header>

      {status ? (
        <p className="form-status history-status" role="status">
          {status}
        </p>
      ) : null}
      {error ? (
        <Notice tone="error" title="History unavailable" role="alert">
          <p>{error}</p>
        </Notice>
      ) : null}

      <div className="history-toolbar">
        <p className="history-toolbar__count" role="status">
          {loading
            ? 'Loading recent history…'
            : `${lookups.length} dictionary ${lookups.length === 1 ? 'lookup' : 'lookups'} and ${translations.length} text ${translations.length === 1 ? 'translation' : 'translations'} stored.`}
        </p>
        <ConfirmAction
          label="Clear all history"
          confirmLabel="Confirm clear history"
          disabled={!hasHistory}
          description={`Delete all ${lookups.length} dictionary ${lookups.length === 1 ? 'lookup' : 'lookups'} and ${translations.length} text ${translations.length === 1 ? 'translation' : 'translations'} from this browser? Saved words, collections, preferences and cached responses are kept. This cannot be undone.`}
          onConfirm={handleClearHistory}
        />
      </div>

      {!loading && !hasHistory ? (
        <Notice tone="info" title="No history yet">
          <p>
            Successful dictionary lookups and text translations will appear here. Failed lookups
            and cancelled or failed translations are not recorded. Try a{' '}
            <Link to="/translate/english-german">dictionary lookup</Link> or{' '}
            <Link to="/text/english-german">text translation</Link>.
          </p>
        </Notice>
      ) : null}

      <section className="history-section" aria-labelledby="lookup-history-heading">
        <h2 id="lookup-history-heading">Dictionary lookups</h2>
        {!loading && lookups.length === 0 ? (
          <p className="muted-note">No successful dictionary lookups recorded yet.</p>
        ) : lookups.length > 0 ? (
          <ul className="history-list">
            {lookups.map((record) => {
              const language = getLanguage(record.language)
              return (
                <li key={record.id} className="history-entry">
                  <div className="history-entry__main">
                    <p className="history-entry__title">
                      <span lang={language?.code} dir={language?.direction}>
                        {record.term}
                      </span>
                    </p>
                    <p className="history-entry__meta">
                      <PairNames pair={record.pair} />
                      <span aria-hidden="true"> · </span>
                      <time dateTime={new Date(record.updatedAt).toISOString()}>
                        {formatTimestamp(record.updatedAt)}
                      </time>
                    </p>
                  </div>
                  <div className="history-entry__actions">
                    <Link
                      className="wiki-button wiki-button--quiet"
                      to={lookupPath(record.pair, record.term)}
                      aria-label={`Open lookup for ${record.term}`}
                    >
                      Open lookup
                    </Link>
                    <button
                      type="button"
                      className="wiki-button wiki-button--quiet"
                      aria-label={`Delete dictionary lookup for ${record.term}`}
                      onClick={() => void handleDeleteLookup(record)}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : null}
      </section>

      <section className="history-section" aria-labelledby="translation-history-heading">
        <h2 id="translation-history-heading">Text translations</h2>
        {!loading && translations.length === 0 ? (
          <p className="muted-note">No successful text translations recorded yet.</p>
        ) : translations.length > 0 ? (
          <ul className="history-list">
            {translations.map((record) => {
              const source = getLanguage(record.pair.source)
              const target = getLanguage(record.pair.target)
              const sourceSnippet = truncateText(record.sourceText, 48)
              return (
                <li key={record.id} className="history-entry history-entry--translation">
                  <div className="history-entry__main">
                    <div className="history-entry__translation-pair">
                      <p className="history-entry__source" lang={source?.code} dir={source?.direction}>
                        {record.sourceText}
                      </p>
                      <p className="history-entry__translated" lang={target?.code} dir={target?.direction}>
                        {record.translatedText}
                      </p>
                    </div>
                    <p className="history-entry__meta">
                      <span className="evidence-badge">Machine translation</span>{' '}
                      <PairNames pair={record.pair} />
                      <span aria-hidden="true"> · </span>
                      {record.providerAttributionName}
                      <span aria-hidden="true"> · </span>
                      <time dateTime={new Date(record.createdAt).toISOString()}>
                        {formatTimestamp(record.createdAt)}
                      </time>
                    </p>
                  </div>
                  <div className="history-entry__actions">
                    <Link
                      className="wiki-button wiki-button--quiet"
                      to={`/text/${pairToSlug(record.pair)}?text=${encodeURIComponent(record.sourceText)}`}
                      aria-label={`Open text translator for ${sourceSnippet}`}
                    >
                      Open text translator
                    </Link>
                    <button
                      type="button"
                      className="wiki-button wiki-button--quiet"
                      aria-label={`Delete translation history entry for ${sourceSnippet}`}
                      onClick={() => void handleDeleteTranslation(record)}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        ) : null}
      </section>
    </article>
  )
}
