import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { usePreferences } from '../../app/PreferencesProvider'
import { useSetTranslationProvider } from '../../app/ProviderContext'
import { ConfirmAction } from '../../components/ConfirmAction'
import { createDefaultTranslationProvider } from '../../lib/api/runtime'
import { isApiError } from '../../lib/api/errors'
import {
  createLocalBackup,
  importLocalBackup,
  serializeBackup,
  type ImportReport,
} from '../../lib/db/backup'
import {
  clearAllLocalData,
  clearCacheData,
  clearHistoryData,
  getLocalDataSummary,
  type LocalDataSummary,
} from '../../lib/db/localData'

const EMPTY_SUMMARY: LocalDataSummary = {
  savedItems: 0,
  collections: 0,
  lookupHistory: 0,
  translationHistory: 0,
  apiCache: 0,
  trainerDecks: 0,
  trainerCards: 0,
  trainerReviews: 0,
  hasProfile: false,
  hasPreferences: false,
  hasProviderSettings: false,
}

function describeError(error: unknown, fallback: string): string {
  return isApiError(error) ? error.message : fallback
}

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(reader.error ?? new Error('The backup file could not be read.'))
    reader.readAsText(file)
  })
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`
}

export function LocalDataSection({
  onChanged,
}: {
  readonly onChanged: () => Promise<void>
}) {
  const { reloadPreferences } = usePreferences()
  const setTranslationProvider = useSetTranslationProvider()
  const fileInputId = useId()
  const conflictId = useId()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [summary, setSummary] = useState<LocalDataSummary>(EMPTY_SUMMARY)
  const [summaryLoading, setSummaryLoading] = useState(true)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [conflict, setConflict] = useState<'skip' | 'replace'>('skip')
  const [importing, setImporting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [report, setReport] = useState<ImportReport | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  const refreshSummary = useCallback(async () => {
    try {
      setSummary(await getLocalDataSummary())
      setSummaryLoading(false)
    } catch {
      setSummaryLoading(false)
      setError('Local data counts could not be read from this browser.')
    }
  }, [])

  useEffect(() => {
    void refreshSummary()
  }, [refreshSummary])

  const clearStatus = () => {
    setStatus('')
    setError('')
  }

  const handleExport = async () => {
    if (exporting) return
    clearStatus()
    setReport(null)
    setExporting(true)
    try {
      const backup = await createLocalBackup()
      const json = serializeBackup(backup)
      const filename = `openlex-backup-${backup.exportedAt.slice(0, 10)}.json`
      let downloaded = false
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        const url = URL.createObjectURL(
          new Blob([json], { type: 'application/json;charset=utf-8' }),
        )
        const link = document.createElement('a')
        link.href = url
        link.download = filename
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 0)
        downloaded = true
      }
      setStatus(
        `Exported ${filename} (backup format version ${backup.version}) with ${plural(
          backup.savedItems.length,
          'saved word',
          'saved words',
        )}, ${plural(backup.collections.length, 'collection', 'collections')}, ${plural(
          backup.trainerCards.length,
          'trainer card',
          'trainer cards',
        )} and ${plural(
          backup.lookupHistory.length + backup.translationHistory.length,
          'history entry',
          'history entries',
        )}. It includes only user-owned records and normalized lexical snapshots; cached responses and custom provider endpoints or API keys are excluded.${downloaded ? '' : ' This browser did not expose a file download for the generated JSON.'}`,
      )
      await refreshSummary()
    } catch (caught) {
      setError(describeError(caught, 'The backup could not be exported in this browser.'))
    } finally {
      setExporting(false)
    }
  }

  const handleImport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (importing) return
    clearStatus()
    setReport(null)
    const file = selectedFile ?? fileInputRef.current?.files?.[0] ?? null
    if (!file) {
      setError('Choose a JSON backup file before importing.')
      return
    }
    setImporting(true)
    try {
      const text = await readFileText(file)
      const imported = await importLocalBackup(text, { conflict })
      setReport(imported)
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      setStatus(
        `Imported backup: added ${imported.totalAdded}, replaced ${imported.totalReplaced} and skipped ${imported.totalSkipped} conflicting ${
          imported.totalSkipped === 1 ? 'record' : 'records'
        }. Existing records were ${
          conflict === 'replace' ? 'replaced when identifiers matched' : 'kept on conflict'
        }.`,
      )
      await reloadPreferences()
      await Promise.all([refreshSummary(), onChanged()])
    } catch (caught) {
      setError(
        `${describeError(caught, 'The backup could not be imported.')} Existing local data was left unchanged.`,
      )
    } finally {
      setImporting(false)
    }
  }

  const handleClearHistory = async () => {
    clearStatus()
    setReport(null)
    const result = await clearHistoryData()
    setStatus(
      `Cleared history: removed ${plural(result.lookupHistory, 'dictionary lookup', 'dictionary lookups')} and ${plural(
        result.translationHistory,
        'text translation entry',
        'text translation entries',
      )}. Saved words, collections, preferences and cached responses were kept.`,
    )
    await refreshSummary()
  }

  const handleClearCache = async () => {
    clearStatus()
    setReport(null)
    const removed = await clearCacheData()
    setStatus(
      `Cleared response cache: removed ${plural(removed, 'cached response', 'cached responses')}. Saved words, collections, history and preferences were kept.`,
    )
    await refreshSummary()
  }

  const handleClearAll = async () => {
    clearStatus()
    setReport(null)
    await clearAllLocalData()
    await reloadPreferences()
    setTranslationProvider(createDefaultTranslationProvider())
    setStatus(
      'Cleared all OpenLex local data in this browser, including preferences, profile, saved words, collections, trainer decks, cards and reviews, history, cached responses and custom provider settings. Appearance and language pair were reset to defaults.',
    )
    await Promise.all([refreshSummary(), onChanged()])
  }

  const hasAnyData =
    summary.savedItems > 0 ||
    summary.collections > 0 ||
    summary.trainerDecks > 0 ||
    summary.trainerCards > 0 ||
    summary.trainerReviews > 0 ||
    summary.lookupHistory > 0 ||
    summary.translationHistory > 0 ||
    summary.apiCache > 0 ||
    summary.hasProfile ||
    summary.hasPreferences ||
    summary.hasProviderSettings
  const hasHistory = summary.lookupHistory > 0 || summary.translationHistory > 0
  const hasCache = summary.apiCache > 0

  return (
    <section id="local-data" className="library-section local-data" aria-labelledby="local-data-heading">
      <h2 id="local-data-heading">Profile, backup and local data</h2>
      <p className="library-section__hint">
        Everything OpenLex remembers stays in this browser profile unless you export a backup.
        Backups never include cached API responses or the custom translation provider endpoint and
        API key.
      </p>

      <div className="local-data__summary-block">
        <h3>Stored in this browser</h3>
        {summaryLoading ? (
          <p className="muted-note" role="status">Reading local data counts…</p>
        ) : (
          <dl className="local-data__summary" aria-label="Stored local data counts">
            <div>
              <dt>Saved words</dt>
              <dd>{summary.savedItems}</dd>
            </div>
            <div>
              <dt>Collections</dt>
              <dd>{summary.collections}</dd>
            </div>
            <div>
              <dt>Dictionary lookups</dt>
              <dd>{summary.lookupHistory}</dd>
            </div>
            <div>
              <dt>Text translations</dt>
              <dd>{summary.translationHistory}</dd>
            </div>
            <div>
              <dt>Trainer decks</dt>
              <dd>{summary.trainerDecks}</dd>
            </div>
            <div>
              <dt>Trainer cards</dt>
              <dd>{summary.trainerCards}</dd>
            </div>
            <div>
              <dt>Trainer reviews</dt>
              <dd>{summary.trainerReviews}</dd>
            </div>
            <div>
              <dt>Cached responses</dt>
              <dd>{summary.apiCache}</dd>
            </div>
            <div>
              <dt>Local profile</dt>
              <dd>{summary.hasProfile ? 'Stored' : 'Not set'}</dd>
            </div>
            <div>
              <dt>Preferences</dt>
              <dd>{summary.hasPreferences ? 'Stored' : 'Defaults'}</dd>
            </div>
            <div>
              <dt>Custom provider settings</dt>
              <dd>{summary.hasProviderSettings ? 'Stored locally' : 'Not set'}</dd>
            </div>
          </dl>
        )}
      </div>

      {status ? (
        <p className="form-status local-data__status" role="status">
          {status}
        </p>
      ) : null}
      {error ? (
        <p className="form-error local-data__error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="local-data__columns">
        <section className="local-data__card" aria-labelledby="backup-export-heading">
          <h3 id="backup-export-heading">Export backup</h3>
          <p>
            Download a versioned JSON backup of preferences, optional local profile, saved words
            with their normalized lexical snapshots, collections, trainer decks, cards and review
            history, lookup history and successful text translation history.
          </p>
          <button
            type="button"
            className="wiki-button"
            disabled={exporting}
            onClick={() => void handleExport()}
          >
            {exporting ? 'Preparing backup…' : 'Export JSON backup'}
          </button>
        </section>

        <section className="local-data__card" aria-labelledby="backup-import-heading">
          <h3 id="backup-import-heading">Import backup</h3>
          <p>
            Import an OpenLex backup after strict schema and version validation. Malformed files
            or unsupported versions are rejected before any existing data is changed.
          </p>
          <form className="local-data__import" onSubmit={(event) => void handleImport(event)}>
            <div className="form-field">
              <label htmlFor={fileInputId}>Backup JSON file</label>
              <input
                ref={fileInputRef}
                id={fileInputId}
                type="file"
                accept=".json,application/json"
                onChange={(event) => setSelectedFile(event.target.files?.[0] ?? null)}
              />
            </div>
            <div className="form-field">
              <label htmlFor={conflictId}>When a record already exists</label>
              <select
                id={conflictId}
                value={conflict}
                onChange={(event) => {
                  if (event.target.value === 'replace' || event.target.value === 'skip') {
                    setConflict(event.target.value)
                  }
                }}
              >
                <option value="skip">Skip existing records (keep current data)</option>
                <option value="replace">Replace existing records with backup versions</option>
              </select>
            </div>
            <button type="submit" className="wiki-button" disabled={importing}>
              {importing ? 'Importing backup…' : 'Import backup'}
            </button>
          </form>
          {report ? (
            <div className="import-report" role="status">
              <h4>Import report</h4>
              <p>
                Preferences: imported. Local profile: {report.profile === 'imported' ? 'imported' : 'cleared'}.
              </p>
              <ul>
                <li>
                  Collections: {report.collections.added} added, {report.collections.replaced} replaced, {report.collections.skipped} skipped.
                </li>
                <li>
                  Saved words: {report.savedItems.added} added, {report.savedItems.replaced} replaced, {report.savedItems.skipped} skipped.
                </li>
                <li>
                  Dictionary lookups: {report.lookupHistory.added} added, {report.lookupHistory.replaced} replaced, {report.lookupHistory.skipped} skipped.
                </li>
                <li>
                  Text translations: {report.translationHistory.added} added, {report.translationHistory.replaced} replaced, {report.translationHistory.skipped} skipped.
                </li>
                <li>
                  Trainer decks: {report.trainerDecks.added} added, {report.trainerDecks.replaced} replaced, {report.trainerDecks.skipped} skipped.
                </li>
                <li>
                  Trainer cards: {report.trainerCards.added} added, {report.trainerCards.replaced} replaced, {report.trainerCards.skipped} skipped.
                </li>
                <li>
                  Trainer reviews: {report.trainerReviews.added} added, {report.trainerReviews.replaced} replaced, {report.trainerReviews.skipped} skipped.
                </li>
              </ul>
              <p>
                Total: {report.totalAdded} added, {report.totalReplaced} replaced, {report.totalSkipped} skipped conflicts.
              </p>
            </div>
          ) : null}
        </section>
      </div>

      <section className="local-data__clear" aria-labelledby="clear-local-data-heading">
        <h3 id="clear-local-data-heading">Clear local data</h3>
        <p>
          These actions are separate. Each asks for confirmation and names exactly what it deletes
          or keeps.
        </p>
        <div className="local-data__clear-actions">
          <ConfirmAction
            label="Clear history"
            confirmLabel="Confirm clear history"
            disabled={!hasHistory}
            description={`Delete ${plural(summary.lookupHistory, 'dictionary lookup', 'dictionary lookups')} and ${plural(summary.translationHistory, 'text translation entry', 'text translation entries')} from this browser? Saved words, collections, preferences and cached responses are kept. This cannot be undone.`}
            onConfirm={handleClearHistory}
          />
          <ConfirmAction
            label="Clear cache"
            confirmLabel="Confirm clear cache"
            disabled={!hasCache}
            description={`Delete ${plural(summary.apiCache, 'cached dictionary or translation response', 'cached dictionary or translation responses')} from this browser? Saved words, collections, history and preferences are kept. This cannot be undone.`}
            onConfirm={handleClearCache}
          />
          <ConfirmAction
            label="Clear all local data"
            confirmLabel="Confirm clear all local data"
            disabled={!hasAnyData}
            description="Delete everything OpenLex stores in this browser: preferences including appearance and language pair, optional local profile, saved words and snapshots, collections, trainer decks, cards and review history, lookup and text translation history, cached responses, and custom translation provider settings including any stored API key. This cannot be undone."
            onConfirm={handleClearAll}
          />
        </div>
      </section>
    </section>
  )
}
