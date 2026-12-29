import { Notice } from './Notice'

export function OfflineNotice({
  detail = 'Appearance, saved words, history and trainer data in this browser remain available. Previously cached dictionary entries and translations can still be read. Live lookups, suggestions and uncached translations need a connection.',
}: {
  readonly detail?: string
}) {
  return (
    <Notice tone="warning" title="You are offline" role="status">
      {detail}
    </Notice>
  )
}
