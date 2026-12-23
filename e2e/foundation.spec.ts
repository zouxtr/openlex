import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const appRelease = (
  JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as {
    version: string
  }
).version

const gehenFixture = JSON.parse(
  readFileSync(
    resolve(process.cwd(), 'src/tests/fixtures/wiktionary/parse-gehen.json'),
    'utf8',
  ),
) as unknown

async function mockGehenLookup(page: Page) {
  await page.route(/^https:\/\/[a-z-]+\.wiktionary\.org\//, async (route) => {
    const url = new URL(route.request().url())
    const action = url.searchParams.get('action')
    if (action === 'opensearch') {
      const search = url.searchParams.get('search') ?? ''
      await route.fulfill({ json: [search, search ? [search] : []] })
      return
    }
    if (action === 'parse') {
      await route.fulfill({ json: gehenFixture })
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

test('home shell is honest, responsive and accessible', async ({ page }, testInfo) => {
  await page.goto('/')

  await expect(
    page.getByRole('heading', { level: 1, name: 'Welcome to OpenLex' }),
  ).toBeVisible()
  await expect(
    page.getByText('Dictionary, verb tables, text translation and phrasebook available'),
  ).toBeVisible()
  await expect(page.getByText(/not affiliated with PONS or Wikipedia/).first()).toBeVisible()

  const headerSearch = page.locator('.site-header').getByRole('search')
  await expect(headerSearch.getByLabel('Word or phrase to look up')).toBeVisible()
  if (testInfo.project.name === 'desktop') {
    await expect(headerSearch.getByLabel('Source language')).toBeVisible()
    await expect(headerSearch.getByLabel('Target language')).toBeVisible()
  } else {
    await expect(headerSearch.getByRole('button', { name: /Change language pair/ })).toBeVisible()
  }

  await expect(page.locator('.nav-link__status').first()).toHaveText('planned')
  await expect(
    page.locator('.sidebar__list a', { hasText: 'Recent lookups' }).locator('.nav-link__status'),
  ).toHaveCount(0)
  await expect(
    page.locator('.sidebar__list a', { hasText: 'Saved words' }).locator('.nav-link__status'),
  ).toHaveCount(0)
  await expect(page.locator('.page-tabs .tab.is-active')).toContainText('Main page')
  await expectNoHorizontalOverflow(page)
  await analyzeAccessibility(page)
})

test('search reaches the dictionary entry and survives a deep-link reload', async ({
  page,
}, testInfo) => {
  await mockGehenLookup(page)
  await page.goto('/')
  const headerSearch = page.locator('.site-header').getByRole('search')

  if (testInfo.project.name !== 'desktop') {
    await headerSearch.getByRole('button', { name: /Change language pair/ }).click()
  }

  await headerSearch.getByLabel('Source language').selectOption('de')
  await headerSearch.getByLabel('Target language').selectOption('en')
  await headerSearch.getByLabel('Word or phrase to look up').fill('gehen')
  await headerSearch.getByRole('button', { name: 'Look up' }).click()

  await expect(page).toHaveURL(/\/translate\/german-english\/gehen$/)
  await expect(
    page.getByRole('heading', { level: 1, name: 'gehen' }),
  ).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  await expect(page.getByText(/Lass uns beide mit dem Hund/, { exact: false }).first()).toBeVisible()

  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'English dictionary meanings' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'gehen' })).toBeVisible()
  await expect(headerSearch.getByLabel('Source language')).toHaveValue('de')
  await expect(headerSearch.getByLabel('Target language')).toHaveValue('en')
  await expectNoHorizontalOverflow(page)
})

test('appearance changes apply live, announce and persist after reload', async ({ page }) => {
  await page.goto('/')
  const header = page.locator('.site-header')
  const html = page.locator('html')

  await header.getByRole('button', { name: /Appearance/ }).click()
  await page.getByRole('radio', { name: 'Dark' }).check()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#101418')
  await expect(page.locator('[role="status"][aria-live="polite"]')).toContainText(
    'Theme changed to dark.',
  )

  await page.getByRole('radio', { name: 'Large' }).check()
  await expect(html).toHaveAttribute('data-text-size', 'large')
  await expect(page.locator('[role="status"][aria-live="polite"]')).toContainText(
    'Text size changed to large.',
  )

  await analyzeAccessibility(page)

  await page.reload()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(html).toHaveAttribute('data-text-size', 'large')
  await header.getByRole('button', { name: /Appearance/ }).click()
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Large' })).toBeChecked()
})

test('mobile navigation is dismissible, marks background inert, and returns focus', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'Mobile drawer behavior')
  await page.goto('/')

  const toggle = page.getByRole('button', { name: 'Show navigation' })
  await toggle.click()
  await expect(page.getByRole('button', { name: 'Hide navigation' })).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  const navigation = page.locator('#site-navigation')
  await expect(navigation).toBeVisible()
  await expect(navigation.getByRole('button', { name: 'Close navigation' })).toBeFocused()
  expect(await page.locator('.layout-main').evaluate((element) => (element as HTMLElement).inert)).toBe(
    true,
  )

  await page.keyboard.press('Escape')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle).toBeFocused()
  await expect(navigation).toBeHidden()
  expect(await page.locator('.layout-main').evaluate((element) => (element as HTMLElement).inert)).toBe(
    false,
  )

  await toggle.click()
  await navigation.getByRole('link', { name: 'About' }).click()
  await expect(page).toHaveURL(/\/about$/)
  await expect(page.getByRole('heading', { level: 1, name: /About OpenLex/ })).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expectNoHorizontalOverflow(page)
})

test('desktop navigation collapses, persists, and reopens', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Desktop rail behavior')
  await page.goto('/')

  const hideButton = page.getByRole('button', { name: 'Hide navigation' })
  await hideButton.click()
  await expect(page.locator('.layout')).toHaveClass(/layout--rail-collapsed/)
  await expect(page.locator('#site-navigation')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Show navigation' })).toHaveAttribute(
    'aria-expanded',
    'false',
  )

  await page.reload()
  await expect(page.locator('.layout')).toHaveClass(/layout--rail-collapsed/)
  const showButton = page.getByRole('button', { name: 'Show navigation' })
  await expect(showButton).toBeVisible()
  await showButton.click()
  await expect(page.locator('#site-navigation')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Hide navigation' })).toBeVisible()
})

test('skip link is the first keyboard stop and moves focus to the content', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Tab')
  const skipLink = page.getByRole('link', { name: 'Skip to main content' })
  await expect(skipLink).toBeFocused()
  await expect(skipLink).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
})

test('RTL requested terms preserve direction and reduced motion is honored', async ({ page }) => {
  await page.route(/^https:\/\/[a-z-]+\.wiktionary\.org\//, async (route) => {
    await route.fulfill({
      json: { error: { code: 'missingtitle', info: 'The page does not exist.' } },
    })
  })
  await page.setViewportSize({ width: 412, height: 915 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/verb-tables/arabic/كتاب')

  const term = page.getByRole('heading', { level: 2, name: 'كتاب' })
  await expect(term).toBeVisible()
  await expect(term).toHaveAttribute('lang', 'ar')
  await expect(term).toHaveAttribute('dir', 'rtl')

  const sidebarTransitionMs = await page
    .locator('#site-navigation')
    .evaluate((element) => parseFloat(getComputedStyle(element).transitionDuration) * 1000)
  expect(sidebarTransitionMs).toBeLessThan(1)
})

test('unknown routes, malformed pairs and unknown languages give useful states', async ({
  page,
}) => {
  const notFoundResponse = await page.goto('/this-route-does-not-exist')
  expect(notFoundResponse?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()

  await page.goto('/translate/german-german/Haus')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Language pair not found' }),
  ).toBeVisible()

  await page.goto('/verb-tables/klingon')
  await expect(page.getByRole('heading', { level: 1, name: 'Language not found' })).toBeVisible()
})

test('planned section routes render honest status notices at their real addresses', async ({
  page,
}) => {
  const routes = [
    ['/learn', /Vocabulary trainer/],
    ['/learn/review', /Review session/],
    ['/learn/decks/week-1', /Deck/],
    ['/about', /About OpenLex/],
    ['/sources', /Sources and licences/],
    ['/settings', /Settings/],
  ] as const

  for (const [path, heading] of routes) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    await expect(page.getByText('Not connected yet')).toBeVisible()
    await expectNoHorizontalOverflow(page)
  }
})

test('PWA manifest and service worker work, including an offline deep-link shell', async ({
  page,
  context,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Service worker check once is sufficient')
  await page.goto('/')

  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href')
  expect(manifestHref).toBeTruthy()
  const manifest = await page.evaluate(async (href) => {
    const response = await fetch(href)
    return (await response.json()) as {
      name: string
      icons: { src: string; sizes: string }[]
    }
  }, manifestHref ?? '/manifest.webmanifest')
  expect(manifest.name).toBe('OpenLex')
  expect(manifest.icons.length).toBeGreaterThanOrEqual(2)

  const serviceWorker = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return null
    const ready = navigator.serviceWorker.ready as Promise<ServiceWorkerRegistration | null>
    const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 8000))
    const registration = await Promise.race([ready, timeout])
    return registration ? { active: Boolean(registration.active) } : null
  })
  expect(serviceWorker?.active).toBe(true)

  await page.reload()
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
  const cacheNames = await page.evaluate(() => caches.keys())
  expect(cacheNames.some((name) => name.startsWith(`openlex-${appRelease}`))).toBe(true)

  try {
    await context.setOffline(true)
    await page.goto('/translate/english-german/offline-shell')
    await expect(
      page.getByRole('heading', { level: 1, name: 'offline-shell' }),
    ).toBeVisible()
    await expect(page.getByText('Could not reach Wiktionary')).toBeVisible()
  } finally {
    await context.setOffline(false)
  }
})
