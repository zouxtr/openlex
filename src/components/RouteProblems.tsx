import { Link } from 'react-router-dom'
import { Notice } from './Notice'
import { PageTabs } from './PageTabs'
import { getLanguage, type LanguagePair } from '../data/languages'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

export function PairSummary({ pair, term }: { pair: LanguagePair; term?: string }) {
  const source = getLanguage(pair.source)
  const target = getLanguage(pair.target)
  if (!source || !target) return null
  return (
    <dl className="request-summary">
      <div>
        <dt>Language pair</dt>
        <dd>
          <span lang={source.code} dir={source.direction}>
            {source.name}
          </span>{' '}
          →{' '}
          <span lang={target.code} dir={target.direction}>
            {target.name}
          </span>
        </dd>
      </div>
      {term ? (
        <div>
          <dt>Requested term</dt>
          <dd>
            <span lang={source.code} dir={source.direction}>
              {term}
            </span>
          </dd>
        </div>
      ) : null}
    </dl>
  )
}

export function PairProblem({ slug }: { slug: string }) {
  useDocumentTitle('Language pair not found')
  return (
    <article className="wiki-page">
      <PageTabs />
      <h1 className="page-title">Language pair not found</h1>
      <Notice tone="warning" title="This pair is not in the language registry">
        The address uses “{slug}”, which is not a valid source–target language pair. Choose a pair
        from the search bar or browse the language registry.
      </Notice>
      <p>
        <Link to="/dictionaries">Browse dictionaries</Link> or return to the{' '}
        <Link to="/">main page</Link>.
      </p>
    </article>
  )
}

export function LanguageProblem({ slug }: { slug: string }) {
  useDocumentTitle('Language not found')
  return (
    <article className="wiki-page">
      <h1 className="page-title">Language not found</h1>
      <Notice tone="warning" title="This language is not in the registry">
        “{slug}” is not a registered language slug. Choose a language through the search bar to see
        a valid address.
      </Notice>
      <p>
        <Link to="/">Return to main page</Link>
      </p>
    </article>
  )
}
