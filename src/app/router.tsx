import type { RouteObject } from 'react-router-dom'
import { AppShell } from './AppShell'
import { RouteErrorPage } from './RouteErrorPage'
import { HomePage } from '../features/home/HomePage'
import { RecentPage } from '../features/history/RecentPage'
import { LibraryPage } from '../features/library/LibraryPage'
import { AboutPage } from '../features/about/AboutPage'
import { SourcesPage } from '../features/sources/SourcesPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { DeckPage } from '../features/trainer/DeckPage'
import { ReviewPage } from '../features/trainer/ReviewPage'
import { TrainerPage } from '../features/trainer/TrainerPage'
import { DictionariesPage } from '../features/directory/DictionariesPage'
import { DictionaryPage } from '../features/dictionary/DictionaryPage'
import { NotFoundPage } from '../features/not-found/NotFoundPage'
import { PhrasebookPage } from '../features/phrasebook/PhrasebookPage'
import { TextTranslationPage } from '../features/text/TextTranslationPage'
import { VerbTablesPage } from '../features/verbs/VerbTablesPage'

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'translate/:pair', element: <DictionaryPage /> },
      { path: 'translate/:pair/:term', element: <DictionaryPage /> },
      { path: 'text/:pair', element: <TextTranslationPage /> },
      { path: 'dictionaries', element: <DictionariesPage /> },
      { path: 'verb-tables', element: <VerbTablesPage /> },
      { path: 'verb-tables/:language', element: <VerbTablesPage /> },
      { path: 'verb-tables/:language/:verb', element: <VerbTablesPage /> },
      { path: 'phrasebook', element: <PhrasebookPage /> },
      { path: 'phrasebook/:pair', element: <PhrasebookPage /> },
      { path: 'learn', element: <TrainerPage /> },
      { path: 'learn/review', element: <ReviewPage /> },
      { path: 'learn/decks/:deckId', element: <DeckPage /> },
      { path: 'recent', element: <RecentPage /> },
      { path: 'saved', element: <LibraryPage /> },
      { path: 'about', element: <AboutPage /> },
      { path: 'sources', element: <SourcesPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
