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
  isDailyGoal,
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
  setDailyGoal: (dailyGoal: number) => void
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
  const changedBeforeLoad = useRef(new Set<keyof Preferences>())
  const loadedRef = useRef(false)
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
        loadedRef.current = true
        const changedFields = new Set(changedBeforeLoad.current)
        changedBeforeLoad.current.clear()
        setPreferences((current) => {
          let next = stored
          if (changedFields.has('theme')) next = { ...next, theme: current.theme }
          if (changedFields.has('textSize')) {
            next = { ...next, textSize: current.textSize }
          }
          if (changedFields.has('pair')) next = { ...next, pair: current.pair }
          if (changedFields.has('railCollapsed')) {
            next = { ...next, railCollapsed: current.railCollapsed }
          }
          if (changedFields.has('dailyGoal')) {
            next = { ...next, dailyGoal: current.dailyGoal }
          }
          return next
        })
        setStorageAvailable(!isMemoryStorageFallbackActive())
        setLoaded(true)
      })
      .catch(() => {
        if (cancelled) return
        loadedRef.current = true
        changedBeforeLoad.current.clear()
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
    changedBeforeLoad.current.clear()
    setPreferences(stored)
    setStorageAvailable(!isMemoryStorageFallbackActive())
  }, [])

  const markChanged = useCallback((field: keyof Preferences) => {
    if (!loadedRef.current) changedBeforeLoad.current.add(field)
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
    markChanged('theme')
    setPreferences((current) => (current.theme === theme ? current : { ...current, theme }))
    setAnnouncement(themeAnnouncements[theme])
  }, [markChanged])

  const setTextSize = useCallback((textSize: TextSizePreference) => {
    markChanged('textSize')
    setPreferences((current) =>
      current.textSize === textSize ? current : { ...current, textSize },
    )
    setAnnouncement(textSizeAnnouncements[textSize])
  }, [markChanged])

  const setDailyGoal = useCallback((dailyGoal: number) => {
    if (!isDailyGoal(dailyGoal)) return
    markChanged('dailyGoal')
    setPreferences((current) =>
      current.dailyGoal === dailyGoal ? current : { ...current, dailyGoal },
    )
    setAnnouncement(
      `Daily goal changed to ${dailyGoal} ${dailyGoal === 1 ? 'review' : 'reviews'}.`,
    )
  }, [markChanged])

  const setPair = useCallback((pair: LanguagePair) => {
    if (pair.source === pair.target) return
    markChanged('pair')
    setPreferences((current) => {
      if (current.pair.source === pair.source && current.pair.target === pair.target) {
        return current
      }
      return { ...current, pair: { source: pair.source, target: pair.target } }
    })
  }, [markChanged])

  const setSourceLanguage = useCallback((code: LanguageCode) => {
    if (!isLanguageCode(code)) return
    markChanged('pair')
    setPreferences((current) => {
      const pair = withSourceLanguage(current.pair, code)
      return pair === current.pair ? current : { ...current, pair }
    })
  }, [markChanged])

  const setTargetLanguage = useCallback((code: LanguageCode) => {
    if (!isLanguageCode(code)) return
    markChanged('pair')
    setPreferences((current) => {
      const pair = withTargetLanguage(current.pair, code)
      return pair === current.pair ? current : { ...current, pair }
    })
  }, [markChanged])

  const swapLanguages = useCallback(() => {
    markChanged('pair')
    setPreferences((current) => ({ ...current, pair: swapLanguagePair(current.pair) }))
  }, [markChanged])

  const toggleRail = useCallback(() => {
    markChanged('railCollapsed')
    setPreferences((current) => ({ ...current, railCollapsed: !current.railCollapsed }))
  }, [markChanged])

  const setRailCollapsed = useCallback((railCollapsed: boolean) => {
    markChanged('railCollapsed')
    setPreferences((current) =>
      current.railCollapsed === railCollapsed ? current : { ...current, railCollapsed },
    )
  }, [markChanged])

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
      setDailyGoal,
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
      setDailyGoal,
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
