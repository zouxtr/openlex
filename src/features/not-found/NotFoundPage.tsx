import { Link } from 'react-router-dom'
import { Notice } from '../../components/Notice'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

export function NotFoundPage() {
  useDocumentTitle('Page not found')

  return (
    <article className="wiki-page">
      <h1 className="page-title">Page not found</h1>
      <Notice tone="warning" title="There is no page at this address">
        The address may be mistyped, or the section may not exist yet. No data has been changed.
      </Notice>
      <p>
        You can <Link to="/">return to the main page</Link> or use the search bar above to choose a
        word and language pair.
      </p>
    </article>
  )
}
