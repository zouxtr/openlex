import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  isLanguageCode,
  swapLanguagePair,
  withSourceLanguage,
  withTargetLanguage,
  type LanguageCode,
  type LanguagePair,
} from '../data/languages'
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  savePreferences,
  type Preferences,
  type TextSizePreference,
  type ThemePreference,
} from '../lib/db/preferences'
import {
  isMemoryStorageFallbackActive,
  subscribeMemoryStorageFallback,
} from '../lib/db/memoryStorage'

type ResolvedTheme = 'light' | 'dark'

interface PreferencesContextValue {
  preferences: Preferences
  loaded: boolean
  storageAvailable: boolean
  resolvedTheme: ResolvedTheme
  announcement: string
  setTheme: (theme: ThemePreference) => void
  setTextSize: (textSize: TextSizePreference) => void
  setPair: (pair: LanguagePair) => void
  setSourceLanguage: (code: LanguageCode) => void
  setTargetLanguage: (code: LanguageCode) => void
  swapLanguages: () => void
  toggleRail: () => void
  setRailCollapsed: (collapsed: boolean) => void
  reloadPreferences: () => Promise<void>
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

const themeAnnouncements: Record<ThemePreference, string> = {
  light: 'Theme changed to light.',
  dark: 'Theme changed to dark.',
  system: 'Theme now follows your system appearance.',
}

const textSizeAnnouncements: Record<TextSizePreference, string> = {
  small: 'Text size changed to small.',
  standard: 'Text size changed to standard.',
  large: 'Text size changed to large.',
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES)
  const [loaded, setLoaded] = useState(false)
  const [storageAvailable, setStorageAvailable] = useState(
    () => !isMemoryStorageFallbackActive(),
  )
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(getSystemTheme)
  const [announcement, setAnnouncement] = useState('')
  const pairChangedBeforeLoad = useRef(false)
  const skipNextSaveRef = useRef(false)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemTheme(mediaQuery.matches ? 'dark' : 'light')
    update()
    mediaQuery.addEventListener?.('change', update)
    return () => mediaQuery.removeEventListener?.('change', update)
  }, [])

  useEffect(() => {
    const unsubscribe = subscribeMemoryStorageFallback(() => {
      setStorageAvailable(false)
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    let cancelled = false
    void loadPreferences()
      .then((stored) => {
        if (cancelled) return
        setPreferences((current) =>
          pairChangedBeforeLoad.current ? { ...stored, pair: current.pair } : stored,
        )
        setStorageAvailable(!isMemoryStorageFallbackActive())
        setLoaded(true)
      })
      .catch(() => {
        if (cancelled) return
        setStorageAvailable(false)
        setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!loaded) return
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false
      return
    }
    let cancelled = false
    void savePreferences(preferences).catch(() => {
      if (!cancelled) setStorageAvailable(false)
    })
    return () => {
      cancelled = true
    }
  }, [preferences, loaded])

  const reloadPreferences = useCallback(async () => {
    const stored = await loadPreferences()
    skipNextSaveRef.current = true
    pairChangedBeforeLoad.current = false
    setPreferences(stored)
    setStorageAvailable(!isMemoryStorageFallbackActive())
  }, [])

  const resolvedTheme: ResolvedTheme =
    preferences.theme === 'system' ? systemTheme : preferences.theme

  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = resolvedTheme
    root.style.colorScheme = resolvedTheme
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', resolvedTheme === 'dark' ? '#101418' : '#ffffff')
  }, [resolvedTheme])

  useLayoutEffect(() => {
    document.documentElement.dataset.textSize = preferences.textSize
  }, [preferences.textSize])

  useEffect(() => {
    if (!announcement) return
    const timeout = window.setTimeout(() => setAnnouncement(''), 3000)
    return () => window.clearTimeout(timeout)
  }, [announcement])

  const setTheme = useCallback((theme: ThemePreference) => {
    setPreferences((current) => (current.theme === theme ? current : { ...current, theme }))
    setAnnouncement(themeAnnouncements[theme])
  }, [])

  const setTextSize = useCallback((textSize: TextSizePreference) => {
    setPreferences((current) =>
      current.textSize === textSize ? current : { ...current, textSize },
    )
    setAnnouncement(textSizeAnnouncements[textSize])
  }, [])

  const setPair = useCallback((pair: LanguagePair) => {
    if (pair.source === pair.target) return
    pairChangedBeforeLoad.current = true
    setPreferences((current) => {
      if (current.pair.source === pair.source && current.pair.target === pair.target) {
        return current
      }
      return { ...current, pair: { source: pair.source, target: pair.target } }
    })
  }, [])

  const setSourceLanguage = useCallback((code: LanguageCode) => {
    if (!isLanguageCode(code)) return
    pairChangedBeforeLoad.current = true
    setPreferences((current) => {
      const pair = withSourceLanguage(current.pair, code)
      return pair === current.pair ? current : { ...current, pair }
    })
  }, [])

  const setTargetLanguage = useCallback((code: LanguageCode) => {
    if (!isLanguageCode(code)) return
    pairChangedBeforeLoad.current = true
    setPreferences((current) => {
      const pair = withTargetLanguage(current.pair, code)
      return pair === current.pair ? current : { ...current, pair }
    })
  }, [])

  const swapLanguages = useCallback(() => {
    pairChangedBeforeLoad.current = true
    setPreferences((current) => ({ ...current, pair: swapLanguagePair(current.pair) }))
  }, [])

  const toggleRail = useCallback(() => {
    setPreferences((current) => ({ ...current, railCollapsed: !current.railCollapsed }))
  }, [])

  const setRailCollapsed = useCallback((railCollapsed: boolean) => {
    setPreferences((current) =>
      current.railCollapsed === railCollapsed ? current : { ...current, railCollapsed },
    )
  }, [])

  const value = useMemo<PreferencesContextValue>(
    () => ({
      preferences,
      loaded,
      storageAvailable,
      resolvedTheme,
      announcement,
      setTheme,
      setTextSize,
      setPair,
      setSourceLanguage,
      setTargetLanguage,
      swapLanguages,
      toggleRail,
      setRailCollapsed,
      reloadPreferences,
    }),
    [
      preferences,
      loaded,
      storageAvailable,
      resolvedTheme,
      announcement,
      setTheme,
      setTextSize,
      setPair,
      setSourceLanguage,
      setTargetLanguage,
      swapLanguages,
      toggleRail,
      setRailCollapsed,
      reloadPreferences,
    ],
  )

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
}

export function usePreferences(): PreferencesContextValue {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('usePreferences must be used inside PreferencesProvider')
  return value
}
