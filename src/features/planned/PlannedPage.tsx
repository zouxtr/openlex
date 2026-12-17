import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Notice } from '../../components/Notice'
import { PageTabs, type PageTabId } from '../../components/PageTabs'
import { useDocumentTitle } from '../../hooks/useDocumentTitle'

interface PlannedPageProps {
  title: string
  tab?: PageTabId
  children: ReactNode
}

export function PlannedPage({ title, tab, children }: PlannedPageProps) {
  useDocumentTitle(`${title} (planned)`)

  return (
    <article className="wiki-page">
      {tab ? <PageTabs active={tab} /> : null}
      <header className="page-header">
        <h1 className="page-title">
          {title} <span className="title-badge title-badge--planned">planned</span>
        </h1>
      </header>
      <Notice tone="info" title="Not connected yet">
        This section belongs to a later implementation gate. No dictionary, translation or learning
        data is requested or saved on this page in the foundation preview.
      </Notice>
      <div className="planned-body">{children}</div>
      <p className="back-link">
        <Link to="/">Return to main page</Link>
      </p>
    </article>
  )
}
