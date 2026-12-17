import { Link } from 'react-router-dom'
import { pairToSlug } from '../data/languages'
import { isSectionPlanned, type SectionId } from '../data/navigation'
import { usePreferences } from '../app/PreferencesProvider'

export type PageTabId = 'home' | 'dictionary' | 'text' | 'learn'

interface TabDefinition {
  readonly id: PageTabId
  readonly label: string
  readonly section: SectionId
  readonly href: (pairSlug: string) => string
}

const TABS: readonly TabDefinition[] = [
  { id: 'home', label: 'Main page', section: 'home', href: () => '/' },
  {
    id: 'dictionary',
    label: 'Dictionary',
    section: 'translate',
    href: (pairSlug) => `/translate/${pairSlug}`,
  },
  {
    id: 'text',
    label: 'Text translation',
    section: 'text',
    href: (pairSlug) => `/text/${pairSlug}`,
  },
  { id: 'learn', label: 'Vocabulary', section: 'learn', href: () => '/learn' },
]

export function PageTabs({ active }: { active?: PageTabId }) {
  const { preferences } = usePreferences()
  const pairSlug = pairToSlug(preferences.pair)

  return (
    <nav className="page-tabs" aria-label="Primary sections">
      <ul>
        {TABS.map((tab) => {
          const isActive = tab.id === active
          const planned = isSectionPlanned(tab.section)
          return (
            <li key={tab.id}>
              <Link
                to={tab.href(pairSlug)}
                className={isActive ? 'tab is-active' : 'tab'}
                aria-current={isActive ? 'page' : undefined}
              >
                <span>{tab.label}</span>
                {planned ? <span className="tab__status">planned</span> : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
