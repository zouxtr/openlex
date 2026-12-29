import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { closeOpenLexDatabase, deleteOpenLexDatabase } from '../../lib/db/database'
import { renderApp } from '../../test/providers'

describe('about and sources pages', () => {
  beforeEach(async () => {
    await deleteOpenLexDatabase()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await closeOpenLexDatabase()
  })

  it('explains scope, non-affiliation, sources, privacy, local storage and limitations', () => {
    renderApp({ initialEntries: ['/about'] })
    const page = within(screen.getByRole('main'))

    expect(
      page.getByRole('heading', { level: 1, name: 'About OpenLex' }),
    ).toBeInTheDocument()
    expect(page.getByText('Not affiliated with PONS or Wikimedia')).toBeInTheDocument()
    expect(
      page.getByText(/does not include PONS editorial\s+content, PONS audio or PONS\/Wikimedia logos/),
    ).toBeInTheDocument()
    expect(page.getByText(/suggestions and entries adapted from\s+Wiktionary/)).toBeInTheDocument()
    expect(page.getByRole('heading', { name: 'Data sources and attribution' })).toBeInTheDocument()
    expect(page.getByText(/CC BY-SA 4.0 attribution/)).toBeInTheDocument()
    expect(page.getByText(/MyMemory is the default provider/)).toBeInTheDocument()
    expect(page.getByRole('heading', { name: 'Application licence' })).toBeInTheDocument()
    expect(page.getByRole('link', { name: /GNU Affero General Public License v3.0 or later/ })).toHaveAttribute(
      'href',
      'https://www.gnu.org/licenses/agpl-3.0.html',
    )
    expect(page.getByText(/It is not a non-commercial licence/)).toBeInTheDocument()
    expect(page.getByRole('heading', { name: 'Privacy and local-only storage' })).toBeInTheDocument()
    expect(page.getByText(/no backend, proxy, analytics/)).toBeInTheDocument()
    expect(page.getByText(/does not\s+load external web fonts/)).toBeInTheDocument()
    expect(page.getByText(/cross-device sync/)).toBeInTheDocument()
    expect(page.getByText(/MyMemory free usage is limited per IP/)).toBeInTheDocument()
    expect(page.getByText(/450 UTF-8 bytes/)).toBeInTheDocument()
    expect(page.getByText(/service-worker\s+updates wait for you/)).toBeInTheDocument()
    expect(page.getByRole('link', { name: /full source, licence and quota notes/ })).toHaveAttribute(
      'href',
      '/sources',
    )
    expect(page.queryByText(/Not connected yet/)).not.toBeInTheDocument()
  })

  it('lists upstream sources, licences, quotas, provider key handling and dependencies', () => {
    renderApp({ initialEntries: ['/sources'] })
    const page = within(screen.getByRole('main'))

    expect(
      page.getByRole('heading', { level: 1, name: 'Sources and licences' }),
    ).toBeInTheDocument()
    expect(page.getByRole('heading', { name: 'Wiktionary — dictionary evidence' })).toBeInTheDocument()
    expect(page.getByRole('link', { name: 'Creative Commons Attribution-ShareAlike 4.0' })).toHaveAttribute(
      'href',
      'https://creativecommons.org/licenses/by-sa/4.0/',
    )
    expect(page.getByRole('link', { name: 'MyMemory' })).toHaveAttribute(
      'href',
      'https://mymemory.translated.net/',
    )
    expect(page.getByText(/5,000 characters\/day/)).toBeInTheDocument()
    expect(page.getByText(/500 bytes; OpenLex splits text at 450 UTF-8 bytes/)).toBeInTheDocument()
    expect(page.getByText(/sent only in the request body/)).toBeInTheDocument()
    expect(page.getByRole('heading', { name: 'OpenLex application licence' })).toBeInTheDocument()
    expect(
      page.getAllByRole('link', { name: /GNU Affero General Public License v3.0 or later/ })[0],
    ).toHaveAttribute('href', 'https://www.gnu.org/licenses/agpl-3.0.html')
    expect(page.getByText(/prevents modified proprietary closed-source versions/)).toBeInTheDocument()
    expect(page.getByText(/It is not a non-commercial licence/)).toBeInTheDocument()
    expect(page.getByRole('table', { name: /Runtime dependency licences/ })).toBeInTheDocument()
    expect(page.getByText('DOMPurify')).toBeInTheDocument()
    expect(page.getByText('MPL-2.0 or Apache-2.0')).toBeInTheDocument()
    expect(page.getByText(/No bundled dictionary corpus/)).toBeInTheDocument()
    expect(page.getByText(/No OpenLex server runtime, serverless function, proxy/)).toBeInTheDocument()
    expect(page.getByText(/No accounts, subscriptions, shop, advertising, analytics/)).toBeInTheDocument()
    expect(page.queryByText(/Not connected yet/)).not.toBeInTheDocument()
  })
})
