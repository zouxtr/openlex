export type SectionId =
  | 'home'
  | 'dictionaries'
  | 'translate'
  | 'text'
  | 'verbs'
  | 'phrasebook'
  | 'learn'
  | 'recent'
  | 'saved'
  | 'about'
  | 'sources'
  | 'settings'

export interface NavigationItem {
  readonly id: SectionId
  readonly label: string
  readonly to: string
}

export interface NavigationGroup {
  readonly title: string
  readonly items: readonly NavigationItem[]
}

export const NAVIGATION_GROUPS: readonly NavigationGroup[] = [
  {
    title: 'Explore',
    items: [
      { id: 'home', label: 'Main page', to: '/' },
      { id: 'translate', label: 'Dictionary', to: '/translate/:source-:target' },
      { id: 'dictionaries', label: 'Browse dictionaries', to: '/dictionaries' },
      { id: 'text', label: 'Text translation', to: '/text/:source-:target' },
      { id: 'verbs', label: 'Verb tables', to: '/verb-tables' },
      { id: 'phrasebook', label: 'Phrasebook', to: '/phrasebook/:source-:target' },
    ],
  },
  {
    title: 'Learn',
    items: [
      { id: 'learn', label: 'Vocabulary trainer', to: '/learn' },
      { id: 'recent', label: 'Recent lookups', to: '/recent' },
      { id: 'saved', label: 'Saved words', to: '/saved' },
    ],
  },
  {
    title: 'Project',
    items: [
      { id: 'about', label: 'About', to: '/about' },
      { id: 'sources', label: 'Sources and licences', to: '/sources' },
      { id: 'settings', label: 'Settings', to: '/settings' },
    ],
  },
]

const PLANNED_SECTIONS = new Set<SectionId>([
  'dictionaries',
  'text',
  'verbs',
  'phrasebook',
  'learn',
  'recent',
  'saved',
  'about',
  'sources',
  'settings',
])

export function isSectionPlanned(section: SectionId): boolean {
  return PLANNED_SECTIONS.has(section)
}

export function resolveNavigationHref(template: string, pairSlug: string): string {
  return template.replaceAll(':source-:target', pairSlug)
}
