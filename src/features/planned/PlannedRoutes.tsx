import type { ReactNode } from 'react'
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
