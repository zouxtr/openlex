import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  LANGUAGES,
  getLanguage,
  isLanguageCode,
  pairToSlug,
  swapLanguagePair,
  withSourceLanguage,
  withTargetLanguage,
  type LanguagePair,
} from '../data/languages'
import { usePreferences } from '../app/PreferencesProvider'
import { useApiProviders } from '../app/ProviderContext'
import { SuggestionController } from '../lib/api/suggestions'
import { SearchIcon, SwapIcon } from './Icons'

interface SearchFormProps {
  variant?: 'header' | 'home'
  collapsiblePairs?: boolean
}

function replacePairInPath(pathname: string, pair: LanguagePair): string | null {
  const segments = pathname.split('/').filter(Boolean)
  if (
    !segments[0] ||
    !segments[1] ||
    !['translate', 'text', 'phrasebook'].includes(segments[0])
  ) {
    return null
  }
  segments[1] = pairToSlug(pair)
  return `/${segments.join('/')}`
}

export function SearchForm({ variant = 'header', collapsiblePairs = false }: SearchFormProps) {
  const { preferences, setPair } = usePreferences()
  const { lexical } = useApiProviders()
  const pair = preferences.pair
  const source = getLanguage(pair.source)
  const [term, setTerm] = useState('')
  const termRef = useRef('')
  const [pairsOpen, setPairsOpen] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeSuggestion, setActiveSuggestion] = useState(-1)
  const suggestionControllerRef = useRef<SuggestionController | null>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const formRef = useRef<HTMLFormElement>(null)
  const pairToggleRef = useRef<HTMLButtonElement>(null)
  const generatedId = useId()
  const pairsId = `${generatedId}-pairs`
  const sourceId = `${generatedId}-source`
  const targetId = `${generatedId}-target`
  const listboxId = `${generatedId}-suggestions`
  const inputId = `${generatedId}-term`
  const showSuggestions = suggestionsOpen && suggestions.length > 0

  useEffect(() => {
    const controller = new SuggestionController({
      load: (prefix, language, signal) =>
        lexical.getSuggestions(prefix, language, signal),
      onResults: (results) => {
        setSuggestions(results)
        setSuggestionsOpen(termRef.current.trim().length > 0 && results.length > 0)
        setActiveSuggestion(-1)
      },
      onError: () => {
        setSuggestions([])
        setSuggestionsOpen(false)
        setActiveSuggestion(-1)
      },
    })
    suggestionControllerRef.current = controller
    return () => {
      controller.cancel()
      suggestionControllerRef.current = null
    }
  }, [lexical])

  useEffect(() => {
    setSuggestions([])
    setSuggestionsOpen(false)
    setActiveSuggestion(-1)
    if (termRef.current.trim()) {
      suggestionControllerRef.current?.query(termRef.current, pair.source)
    }
  }, [pair.source])

  useEffect(() => {
    if (!pairsOpen) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!formRef.current?.contains(event.target as Node)) setPairsOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPairsOpen(false)
        pairToggleRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [pairsOpen])

  useEffect(() => {
    if (!suggestionsOpen) return
    const handlePointerDown = (event: PointerEvent) => {
      if (!formRef.current?.contains(event.target as Node)) setSuggestionsOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => document.removeEventListener('pointerdown', handlePointerDown)
  }, [suggestionsOpen])

  const navigateToTerm = (rawTerm: string) => {
    const trimmed = rawTerm.trim()
    if (!trimmed) return
    setPairsOpen(false)
    setSuggestionsOpen(false)
    setActiveSuggestion(-1)
    suggestionControllerRef.current?.cancel()
    navigate(`/translate/${pairToSlug(pair)}/${encodeURIComponent(trimmed)}`)
  }

  const updatePair = (nextPair: LanguagePair) => {
    setPair(nextPair)
    const nextPath = replacePairInPath(location.pathname, nextPair)
    if (nextPath && nextPath !== location.pathname) {
      navigate(`${nextPath}${location.search}${location.hash}`, { replace: true })
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    navigateToTerm(term)
  }

  const handleInputChange = (value: string) => {
    setTerm(value)
    termRef.current = value
    setActiveSuggestion(-1)
    setSuggestionsOpen(false)
    suggestionControllerRef.current?.query(value, pair.source)
  }

  const chooseSuggestion = (suggestion: string) => {
    setTerm(suggestion)
    termRef.current = suggestion
    navigateToTerm(suggestion)
  }

  const handleInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault()
      setSuggestionsOpen(true)
      setActiveSuggestion((current) =>
        current < suggestions.length - 1 ? current + 1 : 0,
      )
      return
    }
    if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault()
      setSuggestionsOpen(true)
      setActiveSuggestion((current) =>
        current > 0 ? current - 1 : suggestions.length - 1,
      )
      return
    }
    if (event.key === 'Escape' && suggestionsOpen) {
      event.preventDefault()
      setSuggestionsOpen(false)
      setActiveSuggestion(-1)
      return
    }
    if (
      event.key === 'Enter' &&
      suggestionsOpen &&
      activeSuggestion >= 0 &&
      suggestions[activeSuggestion]
    ) {
      event.preventDefault()
      chooseSuggestion(suggestions[activeSuggestion]!)
    }
  }

  return (
    <form
      ref={formRef}
      className={`search search--${variant}`}
      role="search"
      aria-label={variant === 'home' ? 'Dictionary word lookup' : 'Site search'}
      onSubmit={handleSubmit}
    >
      <div className="search__row">
        {collapsiblePairs ? (
          <button
            ref={pairToggleRef}
            type="button"
            className="search__pairs-toggle"
            aria-expanded={pairsOpen}
            aria-controls={pairsId}
            onClick={() =>
              setPairsOpen((current) => {
                if (!current) setSuggestionsOpen(false)
                return !current
              })
            }
          >
            <span>
              {pair.source.toUpperCase()} → {pair.target.toUpperCase()}
            </span>
            <span className="visually-hidden">Change language pair</span>
          </button>
        ) : null}
        <div
          id={pairsId}
          className={[
            'search__pairs',
            collapsiblePairs ? 'search__pairs--collapsible' : '',
            pairsOpen ? 'is-open' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <label className="visually-hidden" htmlFor={sourceId}>
            Source language
          </label>
          <select
            id={sourceId}
            className="lang-select"
            value={pair.source}
            onChange={(event) => {
              if (isLanguageCode(event.target.value)) {
                updatePair(withSourceLanguage(pair, event.target.value))
              }
            }}
          >
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="icon-button search__swap"
            aria-label="Swap languages"
            title="Swap languages"
            onClick={() => updatePair(swapLanguagePair(pair))}
          >
            <SwapIcon size={17} />
          </button>
          <label className="visually-hidden" htmlFor={targetId}>
            Target language
          </label>
          <select
            id={targetId}
            className="lang-select"
            value={pair.target}
            onChange={(event) => {
              if (isLanguageCode(event.target.value)) {
                updatePair(withTargetLanguage(pair, event.target.value))
              }
            }}
          >
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.name}
              </option>
            ))}
          </select>
        </div>
        <div className="search__field">
          <label className="visually-hidden" htmlFor={inputId}>
            Word or phrase to look up
          </label>
          <input
            id={inputId}
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showSuggestions}
            aria-controls={listboxId}
            aria-activedescendant={
              showSuggestions && activeSuggestion >= 0
                ? `${listboxId}-option-${activeSuggestion}`
                : undefined
            }
            value={term}
            onChange={(event) => handleInputChange(event.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder={`Look up a word in ${source?.name ?? 'any language'}`}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          <button type="submit" className="search__submit">
            <SearchIcon size={16} />
            <span className="search__submit-text">Look up</span>
          </button>
          <ul
            id={listboxId}
            role="listbox"
            className="search__suggestions"
            aria-label={`Dictionary suggestions in ${source?.name ?? 'source language'}`}
            hidden={!showSuggestions}
          >
            {showSuggestions
              ? suggestions.map((suggestion, index) => (
                  <li
                    key={suggestion}
                    id={`${listboxId}-option-${index}`}
                    role="option"
                    aria-selected={activeSuggestion === index}
                    className={
                      activeSuggestion === index
                        ? 'search__suggestion is-active'
                        : 'search__suggestion'
                    }
                    onMouseEnter={() => setActiveSuggestion(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseSuggestion(suggestion)}
                  >
                    {suggestion}
                  </li>
                ))
              : null}
          </ul>
        </div>
      </div>
    </form>
  )
}
