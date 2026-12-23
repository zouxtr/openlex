import { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { useApiProviders } from '../../app/ProviderContext'
import type { Language, LanguagePair } from '../../data/languages'
import { lookupPath } from './lookupPaths'

export function NearbyTitlesSection({
  entryTitle,
  pair,
  source,
}: {
  entryTitle: string
  pair: LanguagePair
  source: Language
}) {
  const { lexical } = useApiProviders()
  const headingId = useId()
  const loadNearby = lexical.getNearbyTitles
  const query = useQuery({
    queryKey: ['nearby-titles', lexical.id, source.code, entryTitle],
    queryFn: async ({ signal }) => {
      if (!loadNearby) return []
      try {
        return await loadNearby.call(lexical, entryTitle, source.code, signal)
      } catch (error) {
        if (signal.aborted) throw error
        return []
      }
    },
    enabled: Boolean(loadNearby && entryTitle),
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: false,
  })
  const titles = (query.data ?? []).filter(
    (title) => title.trim() && title.toLowerCase() !== entryTitle.toLowerCase(),
  )
  if (!loadNearby || titles.length === 0) return null

  return (
    <section className="nearby-titles" aria-labelledby={headingId}>
      <h2 id={headingId}>Nearby titles in {source.name}</h2>
      <p className="nearby-titles__note">
        Alphabetically nearby page titles provided by the {source.name} Wiktionary edition. They
        are not translations, synonyms or related words.
      </p>
      <ul className="nearby-titles__list">
        {titles.map((title) => (
          <li key={title} lang={source.code} dir={source.direction}>
            <Link
              to={lookupPath(pair, title)}
              lang={source.code}
              dir={source.direction}
            >
              {title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
