import { useEffect } from 'react'
import { useRouteError } from 'react-router-dom'
import { Brand } from '../components/Brand'
import { ErrorState } from '../components/ErrorState'
import { useDocumentTitle } from '../hooks/useDocumentTitle'

export function RouteErrorPage() {
  const error = useRouteError()
  useDocumentTitle('Something went wrong')

  useEffect(() => {
    if (import.meta.env.DEV) console.error('Route error', error)
  }, [error])

  return (
    <div className="standalone-shell">
      <header className="standalone-header">
        <Brand />
      </header>
      <main id="main-content" className="content standalone-content">
        <ErrorState message="This route could not be displayed. No local data was changed." />
      </main>
    </div>
  )
}
