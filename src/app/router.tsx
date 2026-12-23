import type { RouteObject } from 'react-router-dom'
import { AppShell } from './AppShell'
import { RouteErrorPage } from './RouteErrorPage'
import { HomePage } from '../features/home/HomePage'
import {
  AboutRoute,
  DeckRoute,
  DictionariesRoute,
  LearnReviewRoute,
  LearnRoute,
  RecentRoute,
  SavedRoute,
  SettingsRoute,
  SourcesRoute,
  VerbTablesRoute,
} from '../features/planned/PlannedRoutes'
import { DictionaryPage } from '../features/dictionary/DictionaryPage'
import { NotFoundPage } from '../features/not-found/NotFoundPage'
import { PhrasebookPage } from '../features/phrasebook/PhrasebookPage'
import { TextTranslationPage } from '../features/text/TextTranslationPage'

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
      { path: 'dictionaries', element: <DictionariesRoute /> },
      { path: 'verb-tables', element: <VerbTablesRoute /> },
      { path: 'verb-tables/:language', element: <VerbTablesRoute /> },
      { path: 'verb-tables/:language/:verb', element: <VerbTablesRoute /> },
      { path: 'phrasebook', element: <PhrasebookPage /> },
      { path: 'phrasebook/:pair', element: <PhrasebookPage /> },
      { path: 'learn', element: <LearnRoute /> },
      { path: 'learn/review', element: <LearnReviewRoute /> },
      { path: 'learn/decks/:deckId', element: <DeckRoute /> },
      { path: 'recent', element: <RecentRoute /> },
      { path: 'saved', element: <SavedRoute /> },
      { path: 'about', element: <AboutRoute /> },
      { path: 'sources', element: <SourcesRoute /> },
      { path: 'settings', element: <SettingsRoute /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
