import {
  useCallback,
  useEffect,
  useId,
  useState,
  type FormEvent,
} from 'react'
import { Link } from 'react-router-dom'
import { usePreferences } from '../../app/PreferencesProvider'
import { Notice } from '../../components/Notice'
import { ProviderSettingsForm } from '../../components/ProviderSettingsForm'
import { LANGUAGES, isLanguageCode } from '../../data/languages'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'
import {
  MAX_DAILY_GOAL,
  MIN_DAILY_GOAL,
  isDailyGoal,
  type TextSizePreference,
  type ThemePreference,
} from '../../lib/db/preferences'
import { LocalDataSection } from '../library/LocalDataSection'

const THEME_OPTIONS: readonly { readonly value: ThemePreference; readonly label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Automatic' },
]

const TEXT_SIZE_OPTIONS: readonly {
  readonly value: TextSizePreference
  readonly label: string
}[] = [
  { value: 'small', label: 'Small' },
  { value: 'standard', label: 'Standard' },
  { value: 'large', label: 'Large' },
]

export function SettingsPage() {
  useDocumentTitle('Settings')
  const {
    preferences,
    storageAvailable,
    setTheme,
    setTextSize,
    setSourceLanguage,
    setTargetLanguage,
    swapLanguages,
    setDailyGoal,
    reloadPreferences,
  } = usePreferences()
  const themeName = useId()
  const textSizeName = useId()
  const sourceId = useId()
  const targetId = useId()
  const dailyGoalId = useId()
  const dailyGoalHintId = `${dailyGoalId}-hint`
  const [dailyGoalDraft, setDailyGoalDraft] = useState(String(preferences.dailyGoal))
  const [dailyGoalError, setDailyGoalError] = useState('')
  const [dailyGoalStatus, setDailyGoalStatus] = useState('')
  const [pairStatus, setPairStatus] = useState('')

  useEffect(() => {
    setDailyGoalDraft(String(preferences.dailyGoal))
    setDailyGoalError('')
  }, [preferences.dailyGoal])

  const handleDailyGoalSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setDailyGoalStatus('')
    const trimmed = dailyGoalDraft.trim()
    if (!/^\d+$/.test(trimmed)) {
      setDailyGoalError(
        `Enter a whole number between ${MIN_DAILY_GOAL} and ${MAX_DAILY_GOAL} reviews.`,
      )
      return
    }
    const value = Number(trimmed)
    if (!isDailyGoal(value)) {
      setDailyGoalError(
        `Enter a whole number between ${MIN_DAILY_GOAL} and ${MAX_DAILY_GOAL} reviews.`,
      )
      return
    }
    setDailyGoalError('')
    setDailyGoal(value)
    setDailyGoalDraft(String(value))
    setDailyGoalStatus(`Daily goal saved as ${value} ${value === 1 ? 'review' : 'reviews'}.`)
  }

  const handleLocalDataChanged = useCallback(async () => {
    await reloadPreferences()
  }, [reloadPreferences])

  const source = LANGUAGES.find((language) => language.code === preferences.pair.source)
  const target = LANGUAGES.find((language) => language.code === preferences.pair.target)

  return (
    <article className="wiki-page release-page settings-page">
      <header className="page-header">
        <p className="release-page__kicker">Appearance, defaults and local data</p>
        <h1 className="page-title">Settings</h1>
        <p className="page-lede">
          These controls are saved in this browser only. Changing them never creates an account or
          sends preferences to an OpenLex server.
        </p>
      </header>

      <section className="release-section" aria-labelledby="settings-appearance-heading">
        <h2 id="settings-appearance-heading">Appearance</h2>
        <div className="settings-grid">
          <fieldset className="settings-card">
            <legend>Theme</legend>
            <p className="settings-card__hint">
              Choose a fixed light or dark theme, or follow this device&apos;s colour scheme.
            </p>
            <div className="settings-options">
              {THEME_OPTIONS.map((option) => (
                <label className="settings-choice" key={option.value}>
                  <input
                    type="radio"
                    name={themeName}
                    value={option.value}
                    checked={preferences.theme === option.value}
                    onChange={() => setTheme(option.value)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="settings-card">
            <legend>Text size</legend>
            <p className="settings-card__hint">
              Adjust the reading scale across dictionary entries, controls and dialogs.
            </p>
            <div className="settings-options">
              {TEXT_SIZE_OPTIONS.map((option) => (
                <label className="settings-choice" key={option.value}>
                  <input
                    type="radio"
                    name={textSizeName}
                    value={option.value}
                    checked={preferences.textSize === option.value}
                    onChange={() => setTextSize(option.value)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <p className="settings-hint">
          Appearance also has a quick menu in the header and changes apply immediately. Browser zoom
          continues to work independently.
        </p>
      </section>

      <section className="release-section" aria-labelledby="settings-defaults-heading">
        <h2 id="settings-defaults-heading">Default language pair and daily goal</h2>
        <div className="settings-grid">
          <div className="settings-card">
            <h3>Default language pair</h3>
            <p className="settings-card__hint">
              Used for new searches, text translation and phrasebook links. Selecting the language
              already used on the other side swaps the pair so the two languages always differ.
              Current default: {source?.name ?? preferences.pair.source} →{' '}
              {target?.name ?? preferences.pair.target}.
            </p>
            <div className="settings-pair">
              <div className="field">
                <label htmlFor={sourceId}>Default source language</label>
                <select
                  id={sourceId}
                  className="lang-select"
                  value={preferences.pair.source}
                  onChange={(event) => {
                    if (!isLanguageCode(event.target.value)) return
                    setSourceLanguage(event.target.value)
                    setPairStatus('Default language pair saved in this browser.')
                  }}
                >
                  {LANGUAGES.map((language) => (
                    <option key={language.code} value={language.code}>
                      {language.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="wiki-button wiki-button--quiet"
                onClick={() => {
                  swapLanguages()
                  setPairStatus('Default language pair saved in this browser.')
                }}
              >
                Swap default languages
              </button>
              <div className="field">
                <label htmlFor={targetId}>Default target language</label>
                <select
                  id={targetId}
                  className="lang-select"
                  value={preferences.pair.target}
                  onChange={(event) => {
                    if (!isLanguageCode(event.target.value)) return
                    setTargetLanguage(event.target.value)
                    setPairStatus('Default language pair saved in this browser.')
                  }}
                >
                  {LANGUAGES.map((language) => (
                    <option key={language.code} value={language.code}>
                      {language.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {preferences.pair.source === preferences.pair.target ? (
              <p className="form-error" role="alert">
                Source and target languages must be different.
              </p>
            ) : null}
            {pairStatus ? (
              <p className="form-status" role="status">
                {pairStatus}
              </p>
            ) : null}
          </div>

          <div className="settings-card">
            <h3>Daily trainer goal</h3>
            <p className="settings-card__hint" id={dailyGoalHintId}>
              Set the number of reviews counted toward your daily goal. Enter a whole number from{' '}
              {MIN_DAILY_GOAL} to {MAX_DAILY_GOAL}. The default is 20.
            </p>
            <form className="settings-goal" noValidate onSubmit={handleDailyGoalSubmit}>
              <div className="field">
                <label htmlFor={dailyGoalId}>Daily review goal</label>
                <input
                  id={dailyGoalId}
                  type="number"
                  inputMode="numeric"
                  min={MIN_DAILY_GOAL}
                  max={MAX_DAILY_GOAL}
                  step={1}
                  value={dailyGoalDraft}
                  aria-describedby={dailyGoalHintId}
                  aria-invalid={dailyGoalError ? true : undefined}
                  onChange={(event) => {
                    setDailyGoalDraft(event.target.value)
                    setDailyGoalError('')
                    setDailyGoalStatus('')
                  }}
                />
              </div>
              <button type="submit" className="wiki-button">
                Save daily goal
              </button>
            </form>
            {dailyGoalError ? (
              <p className="form-error" role="alert">
                {dailyGoalError}
              </p>
            ) : null}
            {dailyGoalStatus ? (
              <p className="form-status" role="status">
                {dailyGoalStatus}
              </p>
            ) : null}
            <p className="settings-hint">
              <Link to="/learn">Open the vocabulary trainer</Link> to see progress against this goal.
            </p>
          </div>
        </div>
      </section>

      <section className="release-section" aria-labelledby="settings-provider-heading">
        <h2 id="settings-provider-heading">Translation provider</h2>
        <ProviderSettingsForm />
      </section>

      <section className="release-section" aria-labelledby="settings-storage-heading">
        <h2 id="settings-storage-heading">Cache and storage</h2>
        <Notice
          tone={storageAvailable ? 'info' : 'warning'}
          title={storageAvailable ? 'Browser storage is available' : 'Browser storage is unavailable'}
          role="status"
        >
          {storageAvailable
            ? 'Preferences, saved words, collections, trainer records, history, cached API responses and custom provider settings are stored in this browser profile through IndexedDB. The service worker caches the app shell for offline use.'
            : 'This browser is blocking local storage. Settings, saved data and history work in memory only for this visit and disappear on reload.'}
        </Notice>
        <p>
          Cached dictionary, suggestion, conjugation, nearby-title and translation responses expire
          automatically and can be cleared separately below. Clearing the response cache keeps
          saved words, history and preferences. Clearing all local data removes everything OpenLex
          stored, including preferences and any custom provider key.
        </p>
      </section>

      <LocalDataSection onChanged={handleLocalDataChanged} />

      <p className="back-link">
        <Link to="/about">About OpenLex</Link>
        <span aria-hidden="true"> · </span>
        <Link to="/sources">Sources and licences</Link>
      </p>
    </article>
  )
}
