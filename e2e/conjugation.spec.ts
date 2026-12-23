import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(
      resolve(process.cwd(), 'src/tests/fixtures/wiktionary', name),
      'utf8',
    ),
  ) as unknown
}

const ARABIC_PARSE = {
  parse: {
    title: 'كتاب',
    pageid: 42,
    revid: 43,
    text: {
      '*': `<div class="mw-parser-output">
        <div class="mw-heading mw-heading2"><h2 id="Arabic">Arabic</h2></div>
        <div class="mw-heading mw-heading3"><h3 id="Noun">Noun</h3></div>
        <p>book</p>
        <div class="mw-heading mw-heading4"><h4 id="Declension">Declension</h4></div>
        <table class="inflection-table">
          <caption>Declension of كتاب</caption>
          <tbody>
            <tr><th></th><th>singular</th><th>plural</th></tr>
            <tr><th>nominative</th><td>كِتَاب</td><td>كُتُب</td></tr>
          </tbody>
        </table>
      </div>`,
    },
  },
}

const PARSE_FIXTURES: Record<string, unknown> = {
  gehen: fixture('parse-gehen.json'),
  geht: fixture('parse-geht.json'),
  كتاب: ARABIC_PARSE,
}

async function mockWiktionary(
  page: Page,
  options: { nearby?: readonly string[] } = {},
) {
  await page.route(/^https:\/\/[a-z-]+\.wiktionary\.org\//, async (route) => {
    const url = new URL(route.request().url())
    const action = url.searchParams.get('action')
    if (action === 'opensearch') {
      const search = url.searchParams.get('search') ?? ''
      await route.fulfill({ json: [search, search ? [search] : []] })
      return
    }
    if (action === 'parse') {
      const pageTitle = url.searchParams.get('page') ?? ''
      const payload = PARSE_FIXTURES[pageTitle]
      if (payload) {
        await route.fulfill({ json: payload })
      } else {
        await route.fulfill({
          json: { error: { code: 'missingtitle', info: 'The page does not exist.' } },
        })
      }
      return
    }
    if (action === 'query' && url.searchParams.get('list') === 'allpages') {
      await route.fulfill({
        json: {
          query: {
            allpages: (options.nearby ?? []).map((title) => ({ title })),
          },
        },
      })
      return
    }
    await route.fulfill({ status: 404, body: '' })
  })
}

async function analyzeAccessibility(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  expect(
    results.violations,
    results.violations.map((violation) => `${violation.id}: ${violation.help}`).join('\n'),
  ).toEqual([])
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)
}

test('dictionary directory lists supported pairs, states limits and preserves terms across reverse links', async ({
  page,
}, testInfo) => {
  await mockWiktionary(page)
  await page.goto('/dictionaries?term=gehen')

  await expect(
    page.getByRole('heading', { level: 1, name: 'Browse dictionaries' }),
  ).toBeVisible()
  await expect(page.getByText(/pairs are available across/)).toBeVisible()
  await expect(page.getByRole('heading', { name: /English to other languages/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Pairs without English/ })).toBeVisible()
  await expect(page.getByText(/machine translation/i).first()).toBeVisible()
  await expect(page.locator('a[href="/translate/german-german"]')).toHaveCount(0)
  await page.locator('details[data-source-language="de"] > summary').click()
  const germanToFrench = page.locator(
    '.pair-directory__link[href="/translate/german-french/gehen"]',
  )
  await expect(germanToFrench).toBeVisible()
  await expect(page.getByText(/Pair links currently preserve the term “gehen”/)).toBeVisible()
  await expectNoHorizontalOverflow(page)
  if (testInfo.project.name === 'desktop') {
    await analyzeAccessibility(page)
  }

  await page.getByRole('link', { name: /Reverse pair: German → English/ }).click()
  await expect(page).toHaveURL(/\/translate\/german-english\/gehen$/)
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'gehen' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Nearby titles/ })).toHaveCount(0)
})

test('nearby edition titles appear only when the language edition returns them', async ({
  page,
}, testInfo) => {
  await mockWiktionary(page, { nearby: ['gehend', 'Geest'] })
  await page.goto('/translate/german-english/gehen')

  await expect(
    page.getByRole('heading', { name: 'Nearby titles in German' }),
  ).toBeVisible()
  await expect(page.getByText(/not translations, synonyms or related words/)).toBeVisible()
  const nearbyLink = page.getByRole('link', { name: 'gehend', exact: true })
  await expect(nearbyLink).toHaveAttribute('href', '/translate/german-english/gehend')
  await expect(nearbyLink).toHaveAttribute('lang', 'de')
  await expect(nearbyLink).toHaveAttribute('dir', 'ltr')
  await expectNoHorizontalOverflow(page)
  if (testInfo.project.name === 'desktop') {
    await analyzeAccessibility(page)
  }
})

test('verb tables search, render accessible conjugation tables and retain attribution', async ({
  page,
}, testInfo) => {
  await mockWiktionary(page)
  await page.goto('/verb-tables/german')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Verb tables' }),
  ).toBeVisible()
  await page.getByLabel('Verb or inflected form').fill('gehen')
  await page.getByRole('button', { name: 'Open verb tables' }).click()

  await expect(page).toHaveURL(/\/verb-tables\/german\/gehen$/)
  await expect(page.getByRole('heading', { level: 2, name: 'gehen' })).toBeVisible()
  await expect(
    page.getByRole('heading', { level: 3, name: 'Conjugation' }),
  ).toBeVisible()
  const region = page.getByRole('region', { name: 'Conjugation table 1 for gehen' })
  await expect(region).toHaveAttribute('tabindex', '0')
  const table = region.getByRole('table')
  await expect(table).toHaveAttribute('lang', 'de')
  await expect(table).toHaveAttribute('dir', 'ltr')
  await expect(table.getByRole('rowheader', { name: 'infinitive' })).toBeVisible()
  await expect(table.getByText('gehen').first()).toBeVisible()
  await expect(page.getByRole('link', { name: /the Wiktionary entry/ })).toHaveAttribute(
    'href',
    /en\.wiktionary\.org/,
  )
  await expect(page.getByText(/revision 93122342/)).toBeVisible()
  if (testInfo.project.name === 'mobile') {
    const wideScrollable = await page.locator('.table-scroll').evaluateAll((regions) =>
      regions.some((region) => region.scrollWidth > region.clientWidth + 1),
    )
    expect(wideScrollable).toBe(true)
  }
  await expectNoHorizontalOverflow(page)
  if (testInfo.project.name === 'desktop') {
    await analyzeAccessibility(page)
  }
})

test('verb tables link form-of entries to their lemma and explain missing tables', async ({
  page,
}) => {
  await mockWiktionary(page)
  await page.goto('/verb-tables/german/geht')

  await expect(page.getByText('Form of a verb or word')).toBeVisible()
  const lemmaLink = page.getByRole('link', { name: 'gehen', exact: true })
  await expect(lemmaLink).toHaveAttribute('href', '/verb-tables/german/gehen')
  await expect(page.getByText(/No inflection tables found for “geht”/)).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  await expectNoHorizontalOverflow(page)

  await lemmaLink.click()
  await expect(page).toHaveURL(/\/verb-tables\/german\/gehen$/)
  await expect(
    page.getByRole('region', { name: 'Conjugation table 1 for gehen' }),
  ).toBeVisible()
})

test('right-to-left conjugation tables keep direction and scroll inside their region', async ({
  page,
}) => {
  await mockWiktionary(page)
  await page.goto('/verb-tables/arabic/كتاب')

  const title = page.getByRole('heading', { level: 2, name: 'كتاب' })
  await expect(title).toBeVisible()
  await expect(title).toHaveAttribute('lang', 'ar')
  await expect(title).toHaveAttribute('dir', 'rtl')
  const region = page.getByRole('region', { name: 'Declension table 1 for كتاب' })
  await expect(region).toHaveAttribute('dir', 'rtl')
  await expect(region).toHaveAttribute('tabindex', '0')
  const table = region.getByRole('table')
  await expect(table).toHaveAttribute('lang', 'ar')
  await expect(table).toHaveAttribute('dir', 'rtl')
  await expect(table.getByRole('columnheader', { name: 'singular' })).toBeVisible()
  await expect(table.getByText('كِتَاب')).toBeVisible()
  await expectNoHorizontalOverflow(page)
})
