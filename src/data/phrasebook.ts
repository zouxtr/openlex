import type { LanguageCode } from './languages'

export type PhrasebookCategoryId =
  | 'greetings'
  | 'travel'
  | 'food'
  | 'shopping'
  | 'directions'
  | 'emergencies'

export interface PhrasebookCategory {
  readonly id: PhrasebookCategoryId
  readonly label: string
  readonly description: string
}

export interface PhrasebookAttribution {
  readonly name: string
  readonly url: string
  readonly licenseName: string
  readonly licenseUrl: string
  readonly notice: string
}

export interface PhrasebookPack {
  readonly language: LanguageCode
  readonly title: string
  readonly attribution: PhrasebookAttribution
}

export interface PhrasebookPhrase {
  readonly id: string
  readonly sourceLanguage: LanguageCode
  readonly categoryId: PhrasebookCategoryId
  readonly text: string
}

const PHRASEBOOK_LICENSE = {
  licenseName: 'GNU Affero General Public License v3.0 or later',
  licenseUrl: 'https://www.gnu.org/licenses/agpl-3.0.html',
} as const

const PHRASEBOOK_NOTICE =
  'OpenLex source phrase pack. The original source phrases are licensed under the GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later) as part of the OpenLex project. They are not PONS content and have not been verified by native speakers. Generated target phrases are machine translations.'

export const PHRASEBOOK_CATEGORIES: readonly PhrasebookCategory[] = Object.freeze([
  {
    id: 'greetings',
    label: 'Greetings and introductions',
    description: 'Simple greetings, thanks and polite introductions.',
  },
  {
    id: 'travel',
    label: 'Travel and transport',
    description: 'Tickets, stations, buses and reservations.',
  },
  {
    id: 'food',
    label: 'Food and drink',
    description: 'Ordering, menus, dietary needs and paying.',
  },
  {
    id: 'shopping',
    label: 'Shopping and money',
    description: 'Prices, cards, receipts and trying things on.',
  },
  {
    id: 'directions',
    label: 'Directions and places',
    description: 'Finding places, asking the way and getting oriented.',
  },
  {
    id: 'emergencies',
    label: 'Help and emergencies',
    description: 'Urgent requests for assistance and medical help.',
  },
])

export const PHRASEBOOK_PACKS: readonly PhrasebookPack[] = Object.freeze([
  {
    language: 'en',
    title: 'English source phrases',
    attribution: {
      name: 'OpenLex English phrasebook source pack',
      url: 'https://github.com/zouxtr/openlex',
      ...PHRASEBOOK_LICENSE,
      notice: PHRASEBOOK_NOTICE,
    },
  },
  {
    language: 'de',
    title: 'German source phrases',
    attribution: {
      name: 'OpenLex German phrasebook source pack',
      url: 'https://github.com/zouxtr/openlex',
      ...PHRASEBOOK_LICENSE,
      notice: PHRASEBOOK_NOTICE,
    },
  },
])

export const PHRASEBOOK_PHRASES: readonly PhrasebookPhrase[] = Object.freeze([
  { id: 'en-greetings-hello', sourceLanguage: 'en', categoryId: 'greetings', text: 'Hello.' },
  { id: 'en-greetings-morning', sourceLanguage: 'en', categoryId: 'greetings', text: 'Good morning.' },
  {
    id: 'en-greetings-thanks',
    sourceLanguage: 'en',
    categoryId: 'greetings',
    text: 'Thank you very much.',
  },
  {
    id: 'en-greetings-meet',
    sourceLanguage: 'en',
    categoryId: 'greetings',
    text: 'Nice to meet you.',
  },
  {
    id: 'en-greetings-goodbye',
    sourceLanguage: 'en',
    categoryId: 'greetings',
    text: 'Goodbye, see you soon.',
  },
  {
    id: 'en-travel-station',
    sourceLanguage: 'en',
    categoryId: 'travel',
    text: 'Where is the train station?',
  },
  {
    id: 'en-travel-ticket',
    sourceLanguage: 'en',
    categoryId: 'travel',
    text: 'I would like a ticket to the city centre.',
  },
  {
    id: 'en-travel-bus',
    sourceLanguage: 'en',
    categoryId: 'travel',
    text: 'Does this bus stop at the airport?',
  },
  {
    id: 'en-travel-time',
    sourceLanguage: 'en',
    categoryId: 'travel',
    text: 'What time does the train leave?',
  },
  {
    id: 'en-travel-reservation',
    sourceLanguage: 'en',
    categoryId: 'travel',
    text: 'I have a reservation for two nights.',
  },
  {
    id: 'en-food-table',
    sourceLanguage: 'en',
    categoryId: 'food',
    text: 'A table for two, please.',
  },
  {
    id: 'en-food-menu',
    sourceLanguage: 'en',
    categoryId: 'food',
    text: 'Could I see the menu?',
  },
  { id: 'en-food-vegetarian', sourceLanguage: 'en', categoryId: 'food', text: 'I am vegetarian.' },
  {
    id: 'en-food-bill',
    sourceLanguage: 'en',
    categoryId: 'food',
    text: 'Could I have the bill, please?',
  },
  {
    id: 'en-food-nuts',
    sourceLanguage: 'en',
    categoryId: 'food',
    text: 'Does this dish contain nuts?',
  },
  {
    id: 'en-shopping-cost',
    sourceLanguage: 'en',
    categoryId: 'shopping',
    text: 'How much does this cost?',
  },
  {
    id: 'en-shopping-card',
    sourceLanguage: 'en',
    categoryId: 'shopping',
    text: 'Do you accept cards?',
  },
  {
    id: 'en-shopping-gift',
    sourceLanguage: 'en',
    categoryId: 'shopping',
    text: 'I am looking for a gift.',
  },
  {
    id: 'en-shopping-try',
    sourceLanguage: 'en',
    categoryId: 'shopping',
    text: 'Could I try this on?',
  },
  {
    id: 'en-shopping-receipt',
    sourceLanguage: 'en',
    categoryId: 'shopping',
    text: 'Can I have a receipt, please?',
  },
  {
    id: 'en-directions-pharmacy',
    sourceLanguage: 'en',
    categoryId: 'directions',
    text: 'Where is the nearest pharmacy?',
  },
  {
    id: 'en-directions-museum',
    sourceLanguage: 'en',
    categoryId: 'directions',
    text: 'How do I get to the museum?',
  },
  {
    id: 'en-directions-walk',
    sourceLanguage: 'en',
    categoryId: 'directions',
    text: 'Is it within walking distance?',
  },
  {
    id: 'en-directions-left',
    sourceLanguage: 'en',
    categoryId: 'directions',
    text: 'Turn left at the next street.',
  },
  {
    id: 'en-directions-lost',
    sourceLanguage: 'en',
    categoryId: 'directions',
    text: 'I think I am lost.',
  },
  { id: 'en-emergencies-help', sourceLanguage: 'en', categoryId: 'emergencies', text: 'Help!' },
  {
    id: 'en-emergencies-doctor',
    sourceLanguage: 'en',
    categoryId: 'emergencies',
    text: 'I need a doctor.',
  },
  {
    id: 'en-emergencies-police',
    sourceLanguage: 'en',
    categoryId: 'emergencies',
    text: 'Please call the police.',
  },
  {
    id: 'en-emergencies-hospital',
    sourceLanguage: 'en',
    categoryId: 'emergencies',
    text: 'Where is the nearest hospital?',
  },
  {
    id: 'en-emergencies-passport',
    sourceLanguage: 'en',
    categoryId: 'emergencies',
    text: 'I have lost my passport.',
  },
  { id: 'de-greetings-hello', sourceLanguage: 'de', categoryId: 'greetings', text: 'Hallo.' },
  {
    id: 'de-greetings-morning',
    sourceLanguage: 'de',
    categoryId: 'greetings',
    text: 'Guten Morgen.',
  },
  {
    id: 'de-greetings-thanks',
    sourceLanguage: 'de',
    categoryId: 'greetings',
    text: 'Vielen Dank.',
  },
  {
    id: 'de-greetings-meet',
    sourceLanguage: 'de',
    categoryId: 'greetings',
    text: 'Freut mich, Sie kennenzulernen.',
  },
  {
    id: 'de-greetings-goodbye',
    sourceLanguage: 'de',
    categoryId: 'greetings',
    text: 'Auf Wiedersehen, bis bald.',
  },
  {
    id: 'de-travel-station',
    sourceLanguage: 'de',
    categoryId: 'travel',
    text: 'Wo ist der Bahnhof?',
  },
  {
    id: 'de-travel-ticket',
    sourceLanguage: 'de',
    categoryId: 'travel',
    text: 'Ich möchte eine Fahrkarte ins Stadtzentrum.',
  },
  {
    id: 'de-travel-bus',
    sourceLanguage: 'de',
    categoryId: 'travel',
    text: 'Hält dieser Bus am Flughafen?',
  },
  {
    id: 'de-travel-time',
    sourceLanguage: 'de',
    categoryId: 'travel',
    text: 'Wann fährt der Zug ab?',
  },
  {
    id: 'de-travel-reservation',
    sourceLanguage: 'de',
    categoryId: 'travel',
    text: 'Ich habe für zwei Nächte reserviert.',
  },
  {
    id: 'de-food-table',
    sourceLanguage: 'de',
    categoryId: 'food',
    text: 'Einen Tisch für zwei, bitte.',
  },
  {
    id: 'de-food-menu',
    sourceLanguage: 'de',
    categoryId: 'food',
    text: 'Könnte ich bitte die Speisekarte sehen?',
  },
  {
    id: 'de-food-vegetarian',
    sourceLanguage: 'de',
    categoryId: 'food',
    text: 'Ich esse vegetarisch.',
  },
  {
    id: 'de-food-bill',
    sourceLanguage: 'de',
    categoryId: 'food',
    text: 'Könnte ich bitte die Rechnung haben?',
  },
  {
    id: 'de-food-nuts',
    sourceLanguage: 'de',
    categoryId: 'food',
    text: 'Enthält dieses Gericht Nüsse?',
  },
  {
    id: 'de-shopping-cost',
    sourceLanguage: 'de',
    categoryId: 'shopping',
    text: 'Wie viel kostet das?',
  },
  {
    id: 'de-shopping-card',
    sourceLanguage: 'de',
    categoryId: 'shopping',
    text: 'Kann ich mit Karte bezahlen?',
  },
  {
    id: 'de-shopping-gift',
    sourceLanguage: 'de',
    categoryId: 'shopping',
    text: 'Ich suche ein Geschenk.',
  },
  {
    id: 'de-shopping-try',
    sourceLanguage: 'de',
    categoryId: 'shopping',
    text: 'Kann ich das anprobieren?',
  },
  {
    id: 'de-shopping-receipt',
    sourceLanguage: 'de',
    categoryId: 'shopping',
    text: 'Könnte ich bitte eine Quittung bekommen?',
  },
  {
    id: 'de-directions-pharmacy',
    sourceLanguage: 'de',
    categoryId: 'directions',
    text: 'Wo ist die nächste Apotheke?',
  },
  {
    id: 'de-directions-museum',
    sourceLanguage: 'de',
    categoryId: 'directions',
    text: 'Wie komme ich zum Museum?',
  },
  {
    id: 'de-directions-walk',
    sourceLanguage: 'de',
    categoryId: 'directions',
    text: 'Ist das zu Fuß erreichbar?',
  },
  {
    id: 'de-directions-left',
    sourceLanguage: 'de',
    categoryId: 'directions',
    text: 'Biegen Sie an der nächsten Straße links ab.',
  },
  {
    id: 'de-directions-lost',
    sourceLanguage: 'de',
    categoryId: 'directions',
    text: 'Ich glaube, ich habe mich verlaufen.',
  },
  { id: 'de-emergencies-help', sourceLanguage: 'de', categoryId: 'emergencies', text: 'Hilfe!' },
  {
    id: 'de-emergencies-doctor',
    sourceLanguage: 'de',
    categoryId: 'emergencies',
    text: 'Ich brauche einen Arzt.',
  },
  {
    id: 'de-emergencies-police',
    sourceLanguage: 'de',
    categoryId: 'emergencies',
    text: 'Bitte rufen Sie die Polizei.',
  },
  {
    id: 'de-emergencies-hospital',
    sourceLanguage: 'de',
    categoryId: 'emergencies',
    text: 'Wo ist das nächste Krankenhaus?',
  },
  {
    id: 'de-emergencies-passport',
    sourceLanguage: 'de',
    categoryId: 'emergencies',
    text: 'Ich habe meinen Reisepass verloren.',
  },
])

export function getPhrasebookPack(language: string): PhrasebookPack | undefined {
  return PHRASEBOOK_PACKS.find((pack) => pack.language === language)
}

export function listPhrasebookPhrases(
  language: LanguageCode,
  categoryId: PhrasebookCategoryId,
): PhrasebookPhrase[] {
  return PHRASEBOOK_PHRASES.filter(
    (phrase) => phrase.sourceLanguage === language && phrase.categoryId === categoryId,
  )
}
