import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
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
