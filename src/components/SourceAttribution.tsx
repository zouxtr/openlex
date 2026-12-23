import type { NormalizedLexicalEntry } from '../lib/lexical/models'

export function SourceAttribution({ entry }: { entry: NormalizedLexicalEntry }) {
  return (
    <footer className="entry-source">
      <p>
        Text adapted from{' '}
        <a
          href={entry.source.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          the Wiktionary entry “{entry.source.pageTitle}”
        </a>
        {entry.source.revisionId ? ` (revision ${entry.source.revisionId})` : ''}, available
        under{' '}
        <a
          href="https://creativecommons.org/licenses/by-sa/4.0/"
          target="_blank"
          rel="noopener noreferrer"
        >
          CC BY-SA 4.0
        </a>
        .
      </p>
      <p>
        OpenLex normalizes and displays Wiktionary content. It is independent and not affiliated
        with PONS or Wikimedia.
      </p>
    </footer>
  )
}
