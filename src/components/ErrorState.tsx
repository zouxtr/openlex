import { Link } from 'react-router-dom'
import { Notice } from './Notice'

interface ErrorStateProps {
  message?: string
}

export function ErrorState({
  message = 'This page could not be displayed. Your saved data has not been changed.',
}: ErrorStateProps) {
  return (
    <section className="error-state" aria-labelledby="error-state-title">
      <h1 id="error-state-title" className="page-title">
        Something went wrong
      </h1>
      <Notice tone="error" title="The page stopped while rendering" role="alert">
        {message}
      </Notice>
      <p>
        Try reloading this page, or return to the main page to continue browsing. If the problem
        persists, clearing cached site data in your browser may help.
      </p>
      <div className="button-row">
        <button type="button" className="wiki-button" onClick={() => window.location.reload()}>
          Reload page
        </button>
        <Link className="wiki-button wiki-button--quiet" to="/">
          Return to main page
        </Link>
      </div>
    </section>
  )
}
