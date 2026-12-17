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

const PARSE_FIXTURES: Record<string, unknown> = {
  gehen: fixture('parse-gehen.json'),
  geht: fixture('parse-geht.json'),
  house: fixture('parse-house-english-section.json'),
  'house/translations': fixture('parse-house-translations.json'),
  кон: fixture('parse-kon-bulgarian-section.json'),
}

async function mockWiktionary(page: Page) {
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
    await route.fulfill({ status: 404, body: '' })
  })
}

async function mockMyMemorySuccess(page: Page, translation = 'aller') {
  await page.route(/^https:\/\/api\.mymemory\.translated\.net\//, async (route) => {
    await route.fulfill({
      json: {
        responseStatus: 200,
        responseDetails: '',
        responseData: { translatedText: translation, match: 1 },
      },
    })
  })
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)
}

test('English-to-German entry shows Wiktionary dictionary translations and matched/unmatched glosses', async ({
  page,
}) => {
  await mockWiktionary(page)
  await page.goto('/translate/english-german/house')

  await expect(
    page.getByRole('heading', { name: 'Dictionary translations' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'house' })).toBeVisible()
  await expect(page.getByText('Wiktionary dictionary evidence')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Translations by sense' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Unmatched gloss translations' })).toBeVisible()
  const haus = page.getByRole('link', { name: 'Haus' }).first()
  await expect(haus).toHaveAttribute('href', '/translate/german-english/Haus')
  await expect(haus).toHaveAttribute('lang', 'de')
  await expect(page.getByText('dynasty, familiar descendance').first()).toBeVisible()
  await expect(page.getByText(/Showing the first 40 of/)).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('Bulgarian declension keeps words and transliterations separated', async ({ page }) => {
  await mockWiktionary(page)
  await page.goto('/translate/bulgarian-english/%D0%BA%D0%BE%D0%BD')

  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'кон' })).toBeVisible()
  await expect(page.getByText('кон kon', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('конkon', { exact: true })).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
})

test('non-English pair shows a separately labelled machine translation and keeps dictionary content', async ({
  page,
}) => {
  await mockWiktionary(page)
  await mockMyMemorySuccess(page, 'aller')
  await page.goto('/translate/german-french/gehen')

  await expect(
    page.getByRole('heading', { name: 'Machine translation' }),
  ).toBeVisible()
  await expect(page.locator('.machine-translation')).toHaveText('aller')
  await expect(page.locator('.machine-translation a')).toHaveAttribute(
    'href',
    '/translate/french-german/aller',
  )
  await expect(page.locator('.machine-translation a')).toHaveAttribute('lang', 'fr')
  await expect(page.getByRole('heading', { level: 1, name: 'gehen' })).toBeVisible()
  await expect(page.getByText(/not a dictionary sense/i)).toBeVisible()
  await expect(page.getByText(/Mock|MyMemory/).first()).toBeVisible()
  await expect(page.getByText(/to go/i).first()).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'Conjugation' })).toBeVisible()
  await expectNoHorizontalOverflow(page)
})

test('monolingual view preserves the lookup URL and hides translations', async ({ page }) => {
  await mockWiktionary(page)
  await page.goto('/translate/german-english/gehen')

  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  await page.getByRole('link', { name: 'Monolingual' }).click()
  await expect(page).toHaveURL(/\/translate\/german-english\/gehen\?view=monolingual$/)
  await expect(page.getByText('Monolingual view')).toBeVisible()
  await expect(page.getByText(/not PONS's learner's dictionary/)).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toHaveCount(0)
  await expect(page.getByText(/Let's both walk the dog together/)).toHaveCount(0)
  await expect(page.getByText(/Lass uns beide mit dem Hund/).first()).toBeVisible()

  await page.getByRole('link', { name: 'Bilingual' }).click()
  await expect(page).toHaveURL(/\/translate\/german-english\/gehen$/)
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
})

test('saved entry items persist as Saved after reload and the page passes axe checks', async ({
  page,
}, testInfo) => {
  await mockWiktionary(page)
  await page.goto('/translate/german-english/gehen')

  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  const saveButton = page.locator('.save-button').first()
  await saveButton.click()
  await expect(saveButton).toHaveText('Saved')
  await expect(saveButton).toBeDisabled()

  if (testInfo.project.name === 'desktop') {
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(
      results.violations,
      results.violations.map((violation) => `${violation.id}: ${violation.help}`).join('\n'),
    ).toEqual([])
  }

  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  const persistedButton = page.locator('.save-button').filter({ hasText: 'Saved' }).first()
  await expect(persistedButton).toHaveText('Saved')
  await expect(persistedButton).toBeDisabled()
})

test('form-of and missing-entry states are clear and keyboard-friendly', async ({ page }) => {
  await mockWiktionary(page)
  await page.goto('/translate/german-english/geht')

  await expect(page.getByText('Word form')).toBeVisible()
  await expect(page.locator('.word-form-link, a').filter({ hasText: 'gehen' }).first()).toHaveAttribute(
    'href',
    '/translate/german-english/gehen',
  )
  await expect(page.getByRole('button', { name: 'Play pronunciation' })).toBeVisible()
  await expectNoHorizontalOverflow(page)

  await page.goto('/translate/german-english/NotARealWord')
  await expect(page.getByText('No dictionary entry found')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'NotARealWord' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Search Wiktionary' })).toHaveAttribute(
    'href',
    /en\.wiktionary\.org\/w\/index\.php\?search=NotARealWord/,
  )
})
