import { z } from 'zod'
import { ApiError } from '../api/errors'
import {
  LANGUAGES,
  getLanguage,
  type Language,
  type LanguageCode,
} from '../../data/languages'
import {
  parseLexicalEntry,
  type FallbackSection,
  type FormOf,
  type InflectionCell,
  type InflectionRow,
  type InflectionSection,
  type InflectionTable,
  type LexicalExample,
  type LexicalPartOfSpeech,
  type LexicalRelation,
  type LexicalSense,
  type LexicalTranslation,
  type MediaReference,
  type NormalizedLexicalEntry,
  type Pronunciation,
  type TranslationGlossGroup,
} from './models'
import { resolveTrustedMediaUrl } from './sanitize'

const PARSE_RESPONSE_SCHEMA = z.looseObject({
  parse: z
    .looseObject({
      title: z.string().trim().min(1),
      pageid: z.number().int().optional(),
      revid: z.number().int().positive(),
      text: z.looseObject({
        '*': z.string(),
      }),
    })
    .optional(),
  error: z
    .looseObject({
      code: z.string(),
      info: z.string().optional(),
    })
    .optional(),
})

export interface ParseWiktionaryOptions {
  readonly retrievedAt?: string
}

interface SectionNode {
  readonly title: string
  readonly level: number
  readonly ownNodes: Element[]
  readonly children: SectionNode[]
}

interface HeadingInfo {
  readonly title: string
  readonly level: number
}

const POS_NAMES = new Set([
  'noun',
  'verb',
  'adjective',
  'adverb',
  'pronoun',
  'preposition',
  'conjunction',
  'determiner',
  'interjection',
  'particle',
  'numeral',
  'proper noun',
  'article',
  'contraction',
  'abbreviation',
  'letter',
  'symbol',
  'prefix',
  'suffix',
  'phrase',
  'proverb',
  'postposition',
  'classifier',
  'circumfix',
  'infix',
  'root',
  'prepositional phrase',
  'ideophone',
])

const DEFAULT_EXCLUDED_SELECTORS = [
  '.mw-editsection',
  '.external-link-note',
  '.reference',
  'sup.reference',
  'style',
  'script',
]

const RAW_TEXT_WRAPPER_SELECTORS = '.NavFrame, .toc, table, .inflection-table-wrapper'

const TRANSLATION_LABEL_TO_LANGUAGE = new Map<string, LanguageCode>()
for (const language of LANGUAGES) {
  for (const label of [language.name, language.nativeName, language.wiktionaryHeading]) {
    const key = normalizeWhitespace(label).toLowerCase()
    if (key && !TRANSLATION_LABEL_TO_LANGUAGE.has(key)) {
      TRANSLATION_LABEL_TO_LANGUAGE.set(key, language.code)
    }
  }
}

const GLOSS_MATCH_STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'of',
  'to',
  'in',
  'on',
  'for',
  'or',
  'and',
  'with',
  'from',
  'as',
  'is',
  'are',
  'be',
  'being',
  'by',
  'at',
  'that',
  'which',
  'this',
  'these',
  'those',
  'one',
  'ones',
  'something',
  'someone',
  'somebody',
  'it',
  'its',
  'into',
  'within',
  'used',
  'use',
  'when',
  'where',
  'who',
  'what',
  'not',
  'no',
  'than',
  'then',
  'so',
  'such',
  'other',
  'another',
])

function normalizeWhitespace(value: string): string {
  return value
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function uniqueStrings(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const value of values) {
    if (!value || seen.has(value)) continue
    seen.add(value)
    result.push(value)
  }
  return result
}

function cleanText(element: Element, extraExcluded: readonly string[] = []): string {
  const clone = element.cloneNode(true) as Element
  const selectors = [...DEFAULT_EXCLUDED_SELECTORS, ...extraExcluded]
  for (const selector of selectors) {
    clone.querySelectorAll(selector).forEach((child) => child.remove())
  }
  clone.querySelectorAll('br, hr').forEach((element) => element.replaceWith(' '))
  clone
    .querySelectorAll('p, div, li, dd, dt, td, th, tr, blockquote')
    .forEach((element) => element.append(' '))
  return normalizeWhitespace(clone.textContent ?? '')
}

function normalizedHeadingTitle(title: string): string {
  return normalizeWhitespace(title)
    .toLowerCase()
    .replace(/\s+\d+$/, '')
    .trim()
}

function headingFromNode(node: Element): HeadingInfo | null {
  let heading: Element | null = null
  if (node.matches('h1, h2, h3, h4, h5, h6')) {
    heading = node
  } else if (node.matches('.mw-heading')) {
    heading = node.querySelector(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > h5, :scope > h6')
  }
  if (!heading) return null
  const level = Number(heading.tagName.slice(1))
  if (!Number.isFinite(level)) return null
  const clone = heading.cloneNode(true) as Element
  clone.querySelectorAll('.mw-editsection').forEach((element) => element.remove())
  return {
    title: normalizeWhitespace(clone.textContent ?? ''),
    level,
  }
}

function isLanguageBoundary(node: Element): boolean {
  if (node.matches('.mw-heading')) {
    return node.querySelector(':scope > h2') !== null
  }
  return node.matches('h2')
}

function findLanguageHeading(
  root: Element,
  language: Language,
): Element | null {
  const candidates = Array.from(root.querySelectorAll('h2')).filter(
    (heading) => !heading.closest('.toc'),
  )
  const wanted = [language.wiktionaryHeading, language.name].map((value) =>
    normalizeWhitespace(value),
  )
  for (const name of wanted) {
    const found = candidates.find((heading) => {
      const clone = heading.cloneNode(true) as Element
      clone.querySelectorAll('.mw-editsection').forEach((element) => element.remove())
      return normalizeWhitespace(clone.textContent ?? '') === name
    })
    if (found) return found
  }
  return null
}

function buildSectionTree(languageHeading: Element): SectionNode {
  const headingContainer =
    languageHeading.closest('.mw-heading') ?? languageHeading
  const languageTitle = normalizeWhitespace(languageHeading.textContent ?? '')
  const languageRoot: SectionNode = {
    title: languageTitle,
    level: 2,
    ownNodes: [],
    children: [],
  }
  const stack: SectionNode[] = [languageRoot]
  let node = headingContainer.nextElementSibling

  while (node && !isLanguageBoundary(node)) {
    const heading = headingFromNode(node)
    if (heading) {
      while (stack.length > 1 && stack[stack.length - 1]!.level >= heading.level) {
        stack.pop()
      }
      const section: SectionNode = {
        title: heading.title,
        level: heading.level,
        ownNodes: [],
        children: [],
      }
      stack[stack.length - 1]!.children.push(section)
      stack.push(section)
    } else {
      stack[stack.length - 1]!.ownNodes.push(node)
    }
    node = node.nextElementSibling
  }

  return languageRoot
}

function labelsIn(element: Element): string[] {
  return uniqueStrings(
    Array.from(element.querySelectorAll('.label-content'))
      .map((node) => cleanText(node))
      .filter(Boolean),
  )
}

function extractExamples(li: Element): LexicalExample[] {
  const examples: LexicalExample[] = []
  const exampleNodes = Array.from(li.querySelectorAll('.h-usage-example'))

  for (const exampleNode of exampleNodes) {
    const clone = exampleNode.cloneNode(true) as Element
    const translationNode = clone.querySelector('.e-translation')
    const translation = translationNode
      ? normalizeWhitespace(translationNode.textContent ?? '')
      : undefined
    translationNode?.remove()
    const labels = labelsIn(clone)
    clone.querySelectorAll('.label-content, .usage-label-sense').forEach((node) => node.remove())
    const text = cleanText(clone)
      .replace(/\s*[―–—]\s*$/, '')
      .replace(/^[―–—]\s*/, '')
      .trim()
    if (!text) continue
    examples.push({
      text,
      ...(translation ? { translation } : {}),
      labels,
    })
  }

  return examples
}

function nestedFormDetails(li: Element): { formOf: FormOf; definition: string } | null {
  const formDefinition = li.querySelector('.form-of-definition')
  if (!formDefinition) return null
  const lemmaLink = formDefinition.querySelector(
    '.form-of-definition-link a, a[href^="/wiki/"], a[href]',
  )
  const lemma = lemmaLink
    ? cleanText(lemmaLink) || normalizeWhitespace(lemmaLink.getAttribute('title') ?? '').split('#')[0]!
    : ''
  if (!lemma) return null

  const formsList = li.querySelector(':scope > ol')
  const forms = formsList
    ? Array.from(formsList.children)
        .filter((child) => child.tagName === 'LI')
        .map((child) => cleanText(child, ['ol', 'ul', '.form-of-definition-link']))
        .filter(Boolean)
    : []

  const outerClone = formDefinition.cloneNode(true) as Element
  outerClone.querySelectorAll('ol, ul').forEach((node) => node.remove())
  const outer = cleanText(outerClone)
  const definition = normalizeWhitespace(
    forms.length > 0 ? `${outer} ${forms.join('; ')}` : outer,
  )
  return {
    formOf: { lemma, forms },
    definition,
  }
}

function parseSense(
  li: Element,
  senseId: string,
): { sense: LexicalSense; formOf?: FormOf } | null {
  const labels = uniqueStrings([
    ...labelsIn(li),
    ...Array.from(li.querySelectorAll(':scope > .usage-label-sense .label-content'))
      .map((node) => cleanText(node))
      .filter(Boolean),
  ])
  const examples = extractExamples(li)
  const formDetails = nestedFormDetails(li)

  let definition: string
  if (formDetails) {
    definition = formDetails.definition
  } else {
    const clone = li.cloneNode(true) as Element
    clone
      .querySelectorAll(
        '.h-usage-example, dl, ol, ul, .usage-label-sense, .mw-editsection, style, script',
      )
      .forEach((node) => node.remove())
    definition = cleanText(clone)
  }

  if (!definition) return null

  if (formDetails) {
    const sense: LexicalSense = {
      id: senseId,
      definition,
      labels,
      examples,
      synonyms: [],
      antonyms: [],
      translations: [],
    }
    return { sense, formOf: formDetails.formOf }
  }

  const sense: LexicalSense = {
    id: senseId,
    definition,
    labels,
    examples,
    synonyms: [],
    antonyms: [],
    translations: [],
  }
  return { sense }
}

function extractPronunciationNodes(nodes: readonly Element[]): Pronunciation[] {
  const pronunciations: Pronunciation[] = []
  const seenIpa = new Set<string>()
  const seenAudio = new Set<string>()

  for (const node of nodes) {
    const ipaElements = Array.from(node.querySelectorAll('.IPA'))
    for (const ipaElement of ipaElements) {
      const ipa = cleanText(ipaElement)
      if (!ipa || seenIpa.has(ipa)) continue
      seenIpa.add(ipa)
      const listItem = ipaElement.closest('li')
      const labels = listItem
        ? uniqueStrings(
            Array.from(
              listItem.querySelectorAll('.qualifier-content, .label-content'),
            )
              .map((element) => cleanText(element))
              .filter(Boolean),
          )
        : []
      pronunciations.push({ ipa, labels, audio: [] })
    }

    const audioElements = Array.from(node.querySelectorAll('audio'))
    for (const audio of audioElements) {
      const title = normalizeWhitespace(audio.getAttribute('data-mwtitle') ?? '')
      const sourceElements = Array.from(audio.querySelectorAll(':scope > source'))
      const candidates: { src: string; type: string | undefined }[] =
        sourceElements.length > 0
          ? sourceElements
              .map((source) => ({
                src: source.getAttribute('src') ?? '',
                type: source.getAttribute('type')?.split(';')[0]?.trim(),
              }))
              .filter((candidate) => candidate.src !== '')
          : audio.getAttribute('src')
            ? [
                {
                  src: audio.getAttribute('src') ?? '',
                  type: audio.getAttribute('type')?.split(';')[0]?.trim(),
                },
              ]
            : []

      const audioRefs: MediaReference[] = []
      for (const candidate of candidates) {
        const resolved = resolveTrustedMediaUrl(candidate.src)
        if (!resolved) continue
        const key = `${resolved}|${candidate.type ?? ''}`
        if (seenAudio.has(key)) continue
        seenAudio.add(key)
        audioRefs.push({
          kind: 'audio',
          url: resolved,
          ...(title ? { title } : {}),
          ...(candidate.type ? { mimeType: candidate.type } : {}),
          provider: 'wikimedia',
        })
      }

      if (audioRefs.length > 0) {
        pronunciations.push({ labels: [], audio: audioRefs })
      }
    }
  }

  return pronunciations
}

function extractParagraphs(nodes: readonly Element[]): string[] {
  const paragraphs: string[] = []
  for (const node of nodes) {
    const candidates = node.matches('p')
      ? [node]
      : Array.from(node.querySelectorAll('p'))
    for (const paragraph of candidates) {
      if (paragraph.closest(RAW_TEXT_WRAPPER_SELECTORS)) continue
      const text = cleanText(paragraph)
      if (text) paragraphs.push(text)
    }
  }
  return uniqueStrings(paragraphs)
}

function extractTermsFromNodes(nodes: readonly Element[]): string[] {
  const terms: string[] = []
  for (const node of nodes) {
    const listItems = node.matches('li')
      ? [node]
      : Array.from(node.querySelectorAll('li'))
    for (const li of listItems) {
      if (li.closest('.mw-editsection')) continue
      const links = Array.from(li.querySelectorAll('a[href]')).filter(
        (anchor) => !anchor.closest('.mw-editsection'),
      )
      if (links.length === 1) {
        const text = cleanText(links[0]!)
        if (text) terms.push(text)
        continue
      }
      const text = cleanText(li)
      if (text) terms.push(text)
    }
  }
  return uniqueStrings(terms)
}

function extractTableCells(row: Element): InflectionCell[] {
  const cells: InflectionCell[] = []
  for (const cell of Array.from(row.children)) {
    if (cell.tagName !== 'TH' && cell.tagName !== 'TD') continue
    const parseSpan = (name: 'colspan' | 'rowspan'): number => {
      const parsed = Number.parseInt(cell.getAttribute(name) ?? '1', 10)
      if (!Number.isFinite(parsed) || parsed < 1) return 1
      return Math.min(50, parsed)
    }
    cells.push({
      text: cleanText(cell),
      header: cell.tagName === 'TH',
      colspan: parseSpan('colspan'),
      rowspan: parseSpan('rowspan'),
    })
  }
  return cells
}

function extractInflectionTables(nodes: readonly Element[]): InflectionTable[] {
  const candidateTables: Element[] = []
  for (const node of nodes) {
    if (node.matches('table.inflection-table')) candidateTables.push(node)
    candidateTables.push(...Array.from(node.querySelectorAll('table.inflection-table')))
  }

  let selectedTables = uniqueElements(candidateTables)
  if (selectedTables.length === 0) {
    const allTables: Element[] = []
    for (const node of nodes) {
      if (node.matches('table')) allTables.push(node)
      allTables.push(...Array.from(node.querySelectorAll('table')))
    }
    selectedTables = uniqueElements(allTables).filter(
      (table) => !allTables.some((other) => other !== table && other.contains(table)),
    )
  }

  const tables: InflectionTable[] = []
  for (const table of selectedTables) {
    const captionElement = table.querySelector(':scope > caption')
    const caption = captionElement ? cleanText(captionElement) : ''
    const rows: InflectionRow[] = []
    for (const row of Array.from(table.querySelectorAll('tr'))) {
      if (row.closest('table') !== table) continue
      const cells = extractTableCells(row)
      if (cells.length === 0 || cells.every((cell) => !cell.text)) continue
      rows.push({ cells })
    }
    if (rows.length === 0) continue
    tables.push({
      ...(caption ? { caption } : {}),
      labels: [],
      rows,
    })
  }
  return tables
}

function uniqueElements(elements: readonly Element[]): Element[] {
  const seen = new Set<Element>()
  const result: Element[] = []
  for (const element of elements) {
    if (seen.has(element)) continue
    seen.add(element)
    result.push(element)
  }
  return result
}

function extractInflectionSection(
  section: SectionNode,
  formOf: FormOf | undefined,
): InflectionSection {
  const tables = extractInflectionTables(section.ownNodes)
  const forms = uniqueStrings(
    tables.flatMap((table) =>
      table.rows.flatMap((row) =>
        row.cells.filter((cell) => !cell.header).map((cell) => cell.text).filter(Boolean),
      ),
    ),
  )
  return {
    title: section.title,
    tables,
    forms,
    ...(formOf ? { lemma: formOf.lemma } : {}),
  }
}

function collectDescendantSections(section: SectionNode): SectionNode[] {
  const result: SectionNode[] = []
  for (const child of section.children) {
    result.push(child)
    result.push(...collectDescendantSections(child))
  }
  return result
}

function normalizeForMatching(value: string): string {
  return normalizeWhitespace(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function matchingWords(value: string): string[] {
  return normalizeForMatching(value)
    .split(' ')
    .filter((word) => word.length > 1 && !GLOSS_MATCH_STOP_WORDS.has(word))
}

function findSenseMatch(
  senses: readonly LexicalSense[],
  gloss: string,
): { sense: LexicalSense; score: number } | null {
  const glossPhrase = normalizeForMatching(gloss)
  const glossWords = new Set(matchingWords(gloss))
  if (!glossPhrase || glossWords.size === 0) return null

  const matches: { sense: LexicalSense; score: number }[] = []
  for (const sense of senses) {
    const definitionPhrase = normalizeForMatching(sense.definition)
    const definitionWords = new Set(matchingWords(sense.definition))
    let shared = 0
    for (const word of glossWords) {
      if (definitionWords.has(word)) shared += 1
    }
    let score = shared / glossWords.size
    if (` ${definitionPhrase} `.includes(` ${glossPhrase} `)) score = 1
    if (score >= 0.6) matches.push({ sense, score })
  }
  matches.sort((left, right) => right.score - left.score)
  if (matches.length === 0) return null
  if (
    matches.length > 1 &&
    Math.abs(matches[0]!.score - matches[1]!.score) < 0.05
  ) {
    return null
  }
  return matches[0]!
}

function mergeTranslationLists(
  target: LexicalTranslation[],
  additions: readonly LexicalTranslation[],
): void {
  for (const addition of additions) {
    const existing = target.find(
      (translation) => translation.language === addition.language,
    )
    if (existing) {
      existing.terms = uniqueStrings([...existing.terms, ...addition.terms])
      existing.labels = uniqueStrings([...existing.labels, ...addition.labels])
    } else {
      target.push({
        ...addition,
        terms: [...addition.terms],
        labels: [...addition.labels],
      })
    }
  }
}

function mergeTranslationGroup(
  partOfSpeech: LexicalPartOfSpeech,
  group: TranslationGlossGroup,
  match: { sense: LexicalSense; score: number } | null,
): void {
  const glossKey = normalizeForMatching(group.gloss)
  let existing = partOfSpeech.translationGroups.find(
    (candidate) => normalizeForMatching(candidate.gloss) === glossKey,
  )
  if (!existing) {
    existing = {
      gloss: group.gloss,
      translations: [],
      ...(group.senseId ? { senseId: group.senseId } : {}),
    }
    partOfSpeech.translationGroups.push(existing)
  } else if (group.senseId && !existing.senseId) {
    existing.senseId = group.senseId
  }
  mergeTranslationLists(existing.translations, group.translations)

  if (match && (!existing.senseId || existing.senseId === match.sense.id)) {
    if (!existing.senseId) existing.senseId = match.sense.id
    mergeTranslationLists(match.sense.translations, group.translations)
  }
}

function extractTranslationTable(table: Element): TranslationGlossGroup | null {
  let gloss = normalizeWhitespace(table.getAttribute('data-gloss') ?? '')
  if (!gloss) {
    const heading = table.closest('.NavFrame')?.querySelector('.NavHead')
    gloss = normalizeWhitespace(heading?.textContent ?? '').replace(/\s*—.*$/, '')
  }
  if (!gloss) gloss = 'Translations'

  const grouped = new Map<
    LanguageCode,
    { terms: Set<string>; labels: Set<string> }
  >()

  const items = Array.from(table.querySelectorAll('li')).filter((item) => {
    const parent = item.parentElement
    return parent !== null && !parent.closest('li')
  })

  for (const item of items) {
    const clone = item.cloneNode(true) as Element
    clone.querySelectorAll('ul, ol, dl').forEach((element) => element.remove())
    const text = normalizeWhitespace(clone.textContent ?? '')
    const colon = text.indexOf(':')
    if (colon <= 0) continue
    const languageLabel = text.slice(0, colon).trim().toLowerCase()
    const languageCode = TRANSLATION_LABEL_TO_LANGUAGE.get(languageLabel)
    if (!languageCode) continue
    const language = getLanguage(languageCode)
    if (!language) continue

    const spans = Array.from(clone.querySelectorAll('span[lang]')).filter(
      (span) => !span.classList.contains('tr') && !span.closest('.tpos, .tr'),
    )
    let terms = uniqueStrings(
      spans
        .filter((span) => {
          const lang = (span.getAttribute('lang') ?? '').toLowerCase()
          const code = language.wiktionary.toLowerCase()
          return lang === code || lang.startsWith(`${code}-`)
        })
        .map((span) => cleanText(span))
        .filter(Boolean),
    )
    if (terms.length === 0) {
      terms = uniqueStrings(
        Array.from(clone.querySelectorAll('a[href^="/wiki/"]'))
          .filter((anchor) => !anchor.closest('.tpos, .tr'))
          .map((anchor) => cleanText(anchor))
          .filter(Boolean),
      )
    }
    if (terms.length === 0) continue

    const labels = uniqueStrings(
      Array.from(clone.querySelectorAll('.label-content, .qualifier-content'))
        .map((element) => cleanText(element))
        .filter(Boolean),
    )
    const entry = grouped.get(languageCode) ?? {
      terms: new Set<string>(),
      labels: new Set<string>(),
    }
    for (const term of terms) entry.terms.add(term)
    for (const label of labels) entry.labels.add(label)
    grouped.set(languageCode, entry)
  }

  if (grouped.size === 0) return null
  return {
    gloss,
    translations: Array.from(grouped.entries()).map(([language, data]) => ({
      language,
      terms: [...data.terms],
      labels: [...data.labels],
      source: 'dictionary' as const,
    })),
  }
}

function harvestTranslationTables(
  nodes: readonly Element[],
): TranslationGlossGroup[] {
  const tables: Element[] = []
  for (const node of nodes) {
    if (node.matches('table.translations')) tables.push(node)
    tables.push(...Array.from(node.querySelectorAll('table.translations')))
  }
  const groups: TranslationGlossGroup[] = []
  for (const table of uniqueElements(tables)) {
    const group = extractTranslationTable(table)
    if (group) groups.push(group)
  }
  return groups
}

function extractFallbackBlocks(nodes: readonly Element[]): string[] {
  const blocks: string[] = []
  for (const node of nodes) {
    const elements = node.matches('p, li, dd, dt, blockquote')
      ? [node]
      : Array.from(node.querySelectorAll('p, li, dd, dt, blockquote'))
    let found = false
    for (const element of elements) {
      if (element.closest('.mw-editsection, .toc, style, script')) continue
      const text = cleanText(element)
      if (text) {
        blocks.push(text)
        found = true
      }
    }
    if (!found && !node.matches('.mw-heading')) {
      const text = cleanText(node)
      if (text) blocks.push(text)
    }
  }
  return uniqueStrings(blocks)
}

function collectFallbackSections(
  root: SectionNode,
  consumedOwn: ReadonlySet<SectionNode>,
  consumedWholeSubtree: ReadonlySet<SectionNode>,
): FallbackSection[] {
  const sections: FallbackSection[] = []
  const visit = (section: SectionNode) => {
    for (const child of section.children) {
      if (consumedWholeSubtree.has(child)) continue
      if (!consumedOwn.has(child)) {
        const text = extractFallbackBlocks(child.ownNodes)
        if (text.length > 0) {
          sections.push({ title: child.title, text: text.slice(0, 80) })
        }
      }
      visit(child)
    }
  }
  visit(root)
  return sections
}

function allSectionNodes(section: SectionNode, result: Element[] = []): Element[] {
  for (const node of section.ownNodes) result.push(node)
  for (const child of section.children) allSectionNodes(child, result)
  return result
}

function findTranslationSubpage(
  languageRoot: SectionNode,
  pageTitle: string,
): string | undefined {
  const expected = normalizeWhitespace(
    `${pageTitle.replaceAll('_', ' ')}/translations`,
  ).toLowerCase()
  const nodes = allSectionNodes(languageRoot)
  for (const node of nodes) {
    const anchors = node.matches('a')
      ? [node]
      : Array.from(node.querySelectorAll('a'))
    for (const anchor of anchors) {
      const title = normalizeWhitespace(anchor.getAttribute('title') ?? '')
      const candidate = title.split('#')[0]?.replaceAll('_', ' ').trim() ?? ''
      if (candidate.toLowerCase() === expected) return candidate
      const href = anchor.getAttribute('href') ?? ''
      const match = href.match(/^\/wiki\/(.+?\/translations)(?:#|$)/)
      if (match?.[1]) {
        try {
          const decoded = decodeURIComponent(match[1]).replaceAll('_', ' ')
          if (decodeURIComponent(match[1]).toLowerCase() === expected) return decoded
        } catch {
          continue
        }
      }
    }
  }
  return undefined
}

function parsePartOfSpeech(
  section: SectionNode,
  language: LanguageCode,
  senseCounter: { value: number },
): {
  partOfSpeech: LexicalPartOfSpeech
  inflections: InflectionSection[]
  formOf?: FormOf
  phrases: LexicalExample[]
  derivedTerms: string[]
  relations: LexicalRelation[]
} {
  const partOfSpeech: LexicalPartOfSpeech = {
    name: section.title,
    senses: [],
    relations: [],
    phrases: [],
    derivedTerms: [],
    usageNotes: [],
    translationGroups: [],
  }
  const inflections: InflectionSection[] = []
  const entryPhrases: LexicalExample[] = []
  const entryDerivedTerms: string[] = []
  const entryRelations: LexicalRelation[] = []
  let formOf: FormOf | undefined

  const genderValues: string[] = []
  for (const node of section.ownNodes) {
    for (const genderElement of Array.from(
      node.querySelectorAll('.headword-line .gender'),
    )) {
      const abbreviation = genderElement.querySelector('abbr[title]')
      const title = normalizeWhitespace(abbreviation?.getAttribute('title') ?? '')
        .replace(/\s+gender$/i, '')
        .trim()
      const value = title || cleanText(genderElement)
      if (value) genderValues.push(value)
    }
  }
  const gender = uniqueStrings(genderValues).join(' / ')
  if (gender) partOfSpeech.gender = gender

  const definitions: Element[] = []
  for (const node of section.ownNodes) {
    if (node.matches('ol')) definitions.push(node)
  }
  if (definitions.length === 0) {
    for (const node of section.ownNodes) {
      const nested = Array.from(node.querySelectorAll(':scope > ol'))
      definitions.push(...nested)
    }
  }

  for (const list of definitions) {
    for (const li of Array.from(list.children)) {
      if (li.tagName !== 'LI') continue
      senseCounter.value += 1
      const result = parseSense(li, `sense-${senseCounter.value}`)
      if (!result) continue
      partOfSpeech.senses.push(result.sense)
      if (result.formOf) {
        formOf ??= result.formOf
      }
    }
  }

  for (const descendant of collectDescendantSections(section)) {
    const baseTitle = normalizedHeadingTitle(descendant.title)
    if (
      baseTitle === 'synonyms' ||
      baseTitle === 'antonyms' ||
      baseTitle === 'hypernyms' ||
      baseTitle === 'hyponyms'
    ) {
      const type =
        baseTitle === 'synonyms'
          ? 'synonym'
          : baseTitle === 'antonyms'
            ? 'antonym'
            : baseTitle === 'hypernyms'
              ? 'hypernym'
              : 'hyponym'
      for (const term of extractTermsFromNodes(descendant.ownNodes)) {
        const relation: LexicalRelation = {
          type,
          target: term,
          language,
          labels: [],
        }
        partOfSpeech.relations.push(relation)
        entryRelations.push(relation)
      }
    } else if (baseTitle === 'derived terms') {
      const terms = extractTermsFromNodes(descendant.ownNodes)
      partOfSpeech.derivedTerms.push(...terms)
      entryDerivedTerms.push(...terms)
    } else if (baseTitle === 'related terms' || baseTitle === 'see also') {
      const type = baseTitle === 'see also' ? 'see-also' : 'related'
      for (const term of extractTermsFromNodes(descendant.ownNodes)) {
        const relation: LexicalRelation = {
          type,
          target: term,
          language,
          labels: [],
        }
        partOfSpeech.relations.push(relation)
        entryRelations.push(relation)
      }
    } else if (baseTitle === 'phrases') {
      const phrases = extractTermsFromNodes(descendant.ownNodes).map(
        (text): LexicalExample => ({ text, labels: [] }),
      )
      partOfSpeech.phrases.push(...phrases)
      entryPhrases.push(...phrases)
    } else if (baseTitle === 'usage notes') {
      partOfSpeech.usageNotes.push(...extractParagraphs(descendant.ownNodes))
    } else if (baseTitle === 'translations') {
      for (const group of harvestTranslationTables(descendant.ownNodes)) {
        const match = findSenseMatch(partOfSpeech.senses, group.gloss)
        mergeTranslationGroup(partOfSpeech, group, match)
      }
    } else if (
      baseTitle === 'declension' ||
      baseTitle === 'conjugation' ||
      baseTitle === 'inflection'
    ) {
      const inflectionSection = extractInflectionSection(descendant, formOf)
      if (inflectionSection.tables.length > 0) {
        inflections.push(inflectionSection)
      }
    }
  }

  partOfSpeech.relations = uniqueRelations(partOfSpeech.relations)
  partOfSpeech.derivedTerms = uniqueStrings(partOfSpeech.derivedTerms)
  partOfSpeech.phrases = uniqueExamples(partOfSpeech.phrases)
  partOfSpeech.usageNotes = uniqueStrings(partOfSpeech.usageNotes)

  return {
    partOfSpeech,
    inflections,
    ...(formOf ? { formOf } : {}),
    phrases: uniqueExamples(entryPhrases),
    derivedTerms: uniqueStrings(entryDerivedTerms),
    relations: uniqueRelations(entryRelations),
  }
}

function uniqueRelations(relations: readonly LexicalRelation[]): LexicalRelation[] {
  const seen = new Set<string>()
  const result: LexicalRelation[] = []
  for (const relation of relations) {
    const key = `${relation.type}|${relation.language ?? ''}|${relation.target}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(relation)
  }
  return result
}

function uniqueExamples(examples: readonly LexicalExample[]): LexicalExample[] {
  const seen = new Set<string>()
  const result: LexicalExample[] = []
  for (const example of examples) {
    if (seen.has(example.text)) continue
    seen.add(example.text)
    result.push(example)
  }
  return result
}

function visitSections(
  section: SectionNode,
  language: Language,
  entry: {
    pronunciations: Pronunciation[]
    etymology: string[]
    partsOfSpeech: LexicalPartOfSpeech[]
    inflections: InflectionSection[]
    relations: LexicalRelation[]
    phrases: LexicalExample[]
    derivedTerms: string[]
    formOf?: FormOf
    senseCounter: { value: number }
  },
  consumedOwn: Set<SectionNode>,
  consumedWholeSubtree: Set<SectionNode>,
): void {
  for (const child of section.children) {
    const baseTitle = normalizedHeadingTitle(child.title)

    if (baseTitle === 'etymology') {
      entry.etymology.push(...extractParagraphs(child.ownNodes))
      consumedOwn.add(child)
    } else if (baseTitle === 'pronunciation') {
      entry.pronunciations.push(...extractPronunciationNodes(child.ownNodes))
      consumedOwn.add(child)
      consumedWholeSubtree.add(child)
    } else if (POS_NAMES.has(baseTitle)) {
      const parsed = parsePartOfSpeech(child, language.code, entry.senseCounter)
      entry.partsOfSpeech.push(parsed.partOfSpeech)
      entry.inflections.push(...parsed.inflections)
      entry.relations.push(...parsed.relations)
      entry.phrases.push(...parsed.phrases)
      entry.derivedTerms.push(...parsed.derivedTerms)
      if (parsed.formOf) entry.formOf ??= parsed.formOf
      consumedOwn.add(child)
      consumedWholeSubtree.add(child)
      continue
    }

    visitSections(child, language, entry, consumedOwn, consumedWholeSubtree)
  }
}

function readParsedPage(payload: unknown): {
  title: string
  revid: number
  html: string
} {
  const response = PARSE_RESPONSE_SCHEMA.safeParse(payload)
  if (!response.success) {
    throw new ApiError('invalid-response', 'The dictionary returned an unexpected response.', {
      provider: 'wiktionary',
      cause: response.error,
    })
  }
  if (!response.data.parse) {
    if (response.data.error) {
      const code = response.data.error.code
      if (code === 'missingtitle' || code === 'notfound') {
        throw new ApiError('not-found', 'No dictionary page was found for that term.', {
          provider: 'wiktionary',
          code,
        })
      }
      throw new ApiError(
        'provider',
        response.data.error.info ?? `The dictionary returned API error ${code}.`,
        { provider: 'wiktionary', code },
      )
    }
    throw new ApiError('invalid-response', 'The dictionary response did not contain an entry.', {
      provider: 'wiktionary',
    })
  }
  return {
    title: response.data.parse.title,
    revid: response.data.parse.revid,
    html: response.data.parse.text['*'],
  }
}

export function parseWiktionaryResponse(
  payload: unknown,
  languageCode: LanguageCode,
  options: ParseWiktionaryOptions = {},
): NormalizedLexicalEntry {
  const language = getLanguage(languageCode)
  if (!language) {
    throw new ApiError('invalid-request', `Unknown language: ${String(languageCode)}`, {
      provider: 'wiktionary',
    })
  }

  const parse = readParsedPage(payload)
  const document = new DOMParser().parseFromString(parse.html, 'text/html')
  const root = document.querySelector('.mw-parser-output') ?? document.body
  const languageHeading = findLanguageHeading(root, language)
  if (!languageHeading) {
    throw new ApiError(
      'not-found',
      `No ${language.name} entry was found on this page.`,
      { provider: 'wiktionary', code: 'missing-language-section' },
    )
  }

  const languageSection = buildSectionTree(languageHeading)
  const collected: {
    pronunciations: Pronunciation[]
    etymology: string[]
    partsOfSpeech: LexicalPartOfSpeech[]
    inflections: InflectionSection[]
    relations: LexicalRelation[]
    phrases: LexicalExample[]
    derivedTerms: string[]
    formOf?: FormOf
    senseCounter: { value: number }
  } = {
    pronunciations: [],
    etymology: [],
    partsOfSpeech: [],
    inflections: [],
    relations: [],
    phrases: [],
    derivedTerms: [],
    senseCounter: { value: 0 },
  }
  const consumedOwn = new Set<SectionNode>()
  const consumedWholeSubtree = new Set<SectionNode>()

  visitSections(
    languageSection,
    language,
    collected,
    consumedOwn,
    consumedWholeSubtree,
  )

  const fallbackSections = collectFallbackSections(
    languageSection,
    consumedOwn,
    consumedWholeSubtree,
  )
  const translationSubpage = findTranslationSubpage(languageSection, parse.title)

  const revisionId = parse.revid
  const sourceUrl = `https://en.wiktionary.org/w/index.php?title=${encodeURIComponent(
    parse.title,
  )}&oldid=${revisionId}`

  const entry: NormalizedLexicalEntry = {
    title: parse.title,
    language: language.code,
    script: language.script,
    direction: language.direction,
    source: {
      provider: 'wiktionary',
      pageTitle: parse.title,
      revisionId,
      url: sourceUrl,
      ...(options.retrievedAt ? { retrievedAt: options.retrievedAt } : {}),
      license: 'CC BY-SA 4.0',
    },
    pronunciations: collected.pronunciations,
    etymology: uniqueStrings(collected.etymology),
    partsOfSpeech: collected.partsOfSpeech,
    inflections: collected.inflections,
    relations: uniqueRelations(collected.relations),
    phrases: uniqueExamples(collected.phrases),
    derivedTerms: uniqueStrings(collected.derivedTerms),
    ...(collected.formOf ? { formOf: collected.formOf } : {}),
    ...(translationSubpage ? { translationSubpage } : {}),
    ...(fallbackSections.length > 0 ? { fallbackSections } : {}),
  }

  return parseLexicalEntry(entry)
}

export function mergeTranslationSubpage(
  entry: NormalizedLexicalEntry,
  payload: unknown,
): NormalizedLexicalEntry {
  const language = getLanguage(entry.language)
  if (!language) {
    throw new ApiError('invalid-request', `Unknown language: ${entry.language}`, {
      provider: 'wiktionary',
    })
  }

  const parse = readParsedPage(payload)
  const document = new DOMParser().parseFromString(parse.html, 'text/html')
  const root = document.querySelector('.mw-parser-output') ?? document.body
  const languageHeading = findLanguageHeading(root, language)
  if (!languageHeading) {
    throw new ApiError(
      'not-found',
      `No ${language.name} translations section was found.`,
      { provider: 'wiktionary', code: 'missing-translations-language-section' },
    )
  }

  const tree = buildSectionTree(languageHeading)
  const groupsByPartOfSpeech: {
    posName: string
    groups: TranslationGlossGroup[]
  }[] = []

  const visit = (section: SectionNode) => {
    for (const child of section.children) {
      const baseTitle = normalizedHeadingTitle(child.title)
      if (POS_NAMES.has(baseTitle)) {
        const groups = harvestTranslationTables(allSectionNodes(child))
        if (groups.length > 0) {
          groupsByPartOfSpeech.push({ posName: child.title, groups })
        }
        continue
      }
      visit(child)
    }
  }
  visit(tree)

  const working = parseLexicalEntry(entry)
  for (const { posName, groups } of groupsByPartOfSpeech) {
    const positionName = normalizedHeadingTitle(posName)
    const candidates = working.partsOfSpeech.filter(
      (part) => normalizedHeadingTitle(part.name) === positionName,
    )
    if (candidates.length === 0) continue

    for (const group of groups) {
      const matches: {
        position: LexicalPartOfSpeech
        match: { sense: LexicalSense; score: number }
      }[] = []
      for (const candidate of candidates) {
        const match = findSenseMatch(candidate.senses, group.gloss)
        if (match) matches.push({ position: candidate, match })
      }
      matches.sort((left, right) => right.match.score - left.match.score)

      let chosenPosition = candidates[0]!
      let chosenMatch: { sense: LexicalSense; score: number } | null = null
      if (matches.length > 0) {
        const top = matches[0]!
        const tied =
          matches.length > 1 &&
          Math.abs(top.match.score - matches[1]!.match.score) < 0.05
        if (!tied) {
          chosenPosition = top.position
          chosenMatch = top.match
        }
      }
      mergeTranslationGroup(chosenPosition, group, chosenMatch)
    }
  }

  return parseLexicalEntry(working)
}
