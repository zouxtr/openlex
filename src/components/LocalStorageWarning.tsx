import { usePreferences } from '../app/PreferencesProvider'
import { Notice } from './Notice'

export function LocalStorageWarning() {
  const { loaded, storageAvailable } = usePreferences()
  if (!loaded || storageAvailable) return null
  return (
    <Notice tone="warning" title="Browser storage unavailable" role="status">
      This browser is blocking local storage. Appearance, language pair, profile, saved words,
      collections, trainer decks, cards, reviews and history changes work in memory only for this
      visit and will disappear on reload.
    </Notice>
  )
}
