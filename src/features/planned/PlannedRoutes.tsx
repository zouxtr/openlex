import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  LanguageProblem,
  PairProblem,
  PairSummary,
} from '../../components/RouteProblems'
import { getLanguageBySlug, parsePairSlug } from '../../data/languages'
import { PlannedPage } from './PlannedPage'

function DetailList({ items }: { items: readonly string[] }) {
  return (
    <ul className="planned-list">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

interface SimplePlannedPageProps {
  title: string
  description: string
  details?: readonly string[]
  children?: ReactNode
}

function SimplePlannedPage({ title, description, details, children }: SimplePlannedPageProps) {
  return (
    <PlannedPage title={title}>
      <p>{description}</p>
      {details ? <DetailList items={details} /> : null}
      {children}
    </PlannedPage>
  )
}

export function TextTranslationRoute() {
  const { pair: pairSlug = '' } = useParams()
  const pair = parsePairSlug(pairSlug)
  if (!pair) return <PairProblem slug={pairSlug} />

  return (
    <PlannedPage title="Text translation" tab="text">
      <p>
        This address is reserved for the free-form text translator. No text is sent to any
        translation service in this preview.
      </p>
      <PairSummary pair={pair} />
      <h2>What will be here</h2>
      <DetailList
        items={[
          'Sentence-aware input translation with an explicit language-pair selection.',
          'Progress, cancellation, copy and speech controls with provider attribution.',
          'A clear machine-translation label, local quota estimate, and offline/quota error states.',
          'Optional settings for a user-configured CORS-enabled translation engine.',
        ]}
      />
    </PlannedPage>
  )
}

export function DictionariesRoute() {
  return (
    <SimplePlannedPage
      title="Browse dictionaries"
      description="The pair directory will list only language combinations that a configured provider can actually attempt, with coverage notes and links to each pair."
      details={[
        'Language names and scripts from the central registry.',
        'Pair links that preserve the current term where safe.',
        'Honest coverage limits instead of a claim of PONS-equivalent editorial depth.',
      ]}
    />
  )
}

export function VerbTablesRoute() {
  const { language: languageSlug, verb } = useParams()
  const language = languageSlug ? getLanguageBySlug(languageSlug) : undefined
  if (languageSlug && !language) return <LanguageProblem slug={languageSlug} />

  return (
    <PlannedPage title="Verb tables">
      <p>
        This area is reserved for searching verbs and displaying conjugated forms extracted from
        dictionary entries. No conjugation data is requested in this preview.
      </p>
      {language ? (
        <dl className="request-summary">
          <div>
            <dt>Requested language</dt>
            <dd>
              <span lang={language.code} dir={language.direction}>
                {language.name}
              </span>
            </dd>
          </div>
          {verb ? (
            <div>
              <dt>Requested verb</dt>
              <dd>
                <span lang={language.code} dir={language.direction}>
                  {verb}
                </span>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p>No language is selected yet. The future lookup form will offer registered languages.</p>
      )}
      <h2>What will be here</h2>
      <DetailList
        items={[
          'Verb search and lemma links for languages whose entries provide inflection tables.',
          'Accessible tables for tenses and persons, including wide and right-to-left layouts.',
          'Form-of queries linked to the lemma, with an explanation when a table is unavailable.',
        ]}
      />
    </PlannedPage>
  )
}

export function PhrasebookRoute() {
  const { pair: pairSlug } = useParams()
  const pair = pairSlug ? parsePairSlug(pairSlug) : null
  if (pairSlug && !pair) return <PairProblem slug={pairSlug} />

  return (
    <PlannedPage title="Phrasebook">
      <p>
        The phrasebook will provide reusable situation categories and source phrases, with target
        text generated through the configured translation provider and labelled as machine
        translation. No phrase translation is requested in this preview.
      </p>
      {pair ? <PairSummary pair={pair} /> : null}
      <h2>What will be here</h2>
      <DetailList
        items={[
          'Categories such as greetings, travel, food, shopping, directions and emergencies.',
          'Copy, speak, save and add-to-trainer actions for each phrase.',
          'Clear source attribution and provider/language labels.',
        ]}
      />
    </PlannedPage>
  )
}

export function LearnRoute() {
  return (
    <SimplePlannedPage
      title="Vocabulary trainer"
      description="The vocabulary trainer will turn saved senses, examples and phrases into local decks reviewed with spaced repetition. No cards or review data exist in this preview."
      details={[
        'Local decks with due and new counts, plus suspend and delete controls.',
        'Flashcard, multiple-choice, typed recall and available-audio review modes.',
        'Daily goal, streak and accuracy statistics derived from local review history.',
      ]}
    />
  )
}

export function LearnReviewRoute() {
  return (
    <PlannedPage title="Review session">
      <p>
        This route is reserved for a trainer review session. The scheduling engine and quiz modes
        belong to the vocabulary-trainer gate, so no review is started here.
      </p>
      <p>
        <Link to="/learn">View the vocabulary trainer plan</Link>
      </p>
    </PlannedPage>
  )
}

export function DeckRoute() {
  const { deckId } = useParams()
  return (
    <PlannedPage title="Deck">
      <p>
        This route will show a local vocabulary deck and its cards. Deck management is not connected
        in this preview.
      </p>
      {deckId ? (
        <dl className="request-summary">
          <div>
            <dt>Requested deck</dt>
            <dd>{deckId}</dd>
          </div>
        </dl>
      ) : null}
    </PlannedPage>
  )
}

export function RecentRoute() {
  return (
    <SimplePlannedPage
      title="Recent lookups"
      description="Recent dictionary lookups and successful text translations will be stored only in this browser, with open, delete and clear actions. No history is recorded in this preview."
    />
  )
}

export function SavedRoute() {
  return (
    <SimplePlannedPage
      title="Saved words"
      description="Saved senses, examples and phrases will support notes, tags, collections, filtering and deletion in local browser storage. No saved-word library is connected in this preview."
    />
  )
}

export function AboutRoute() {
  return (
    <SimplePlannedPage
      title="About OpenLex"
      description="OpenLex is an independent, client-side language reference and learning application. It has no affiliation with PONS or Wikipedia, and it does not include PONS editorial content or branding."
      details={[
        'Dictionary entries and translations will come from public, attributable sources.',
        'There is no OpenLex account system, advertising, tracking, subscription or shop.',
        'Personal data stays in this browser profile; cross-device sync is not offered.',
      ]}
    />
  )
}

export function SourcesRoute() {
  return (
    <SimplePlannedPage
      title="Sources and licences"
      description="This page will list every upstream content source, provider interface, licence and attribution note when those integrations are implemented. No dictionary or translation data is being fetched in the current preview."
      details={[
        'Dictionary content attribution and share-alike notice.',
        'Translation provider terms and quota information.',
        'Phrase source licences and application dependencies.',
      ]}
    />
  )
}

export function SettingsRoute() {
  return (
    <SimplePlannedPage
      title="Settings"
      description="Theme, text size, default language pair and navigation preferences are already available from the Appearance menu and search controls, stored locally through IndexedDB. The full settings page for translation provider and data management belongs to a later gate."
      details={[
        'Local storage controls for history, cache and all user-owned data.',
        'Validated JSON backup import and export that excludes provider keys.',
        'An optional custom translation engine. Its endpoint and key are stored only in this browser and are visible to anyone with access to this browser profile. A key is sent only to that configured engine in its request body, never placed in a URL.',
      ]}
    />
  )
}
