import { useId } from 'react'
import type { Language } from '../data/languages'
import type {
  InflectionCell,
  InflectionRow,
  NormalizedLexicalEntry,
} from '../lib/lexical/models'

export interface InflectionTablesProps {
  readonly entry: NormalizedLexicalEntry
  readonly source: Language
  readonly headingLevel?: 2 | 3
}

function renderCells(row: InflectionRow, columnHeaderRow: boolean) {
  return row.cells.map((cell: InflectionCell, cellIndex: number) => {
    const spanProps = {
      colSpan: cell.colspan > 1 ? cell.colspan : undefined,
      rowSpan: cell.rowspan > 1 ? cell.rowspan : undefined,
    }
    if (!cell.header || cell.text === '') {
      return (
        <td key={`cell-${cellIndex}`} {...spanProps}>
          {cell.text}
        </td>
      )
    }
    return (
      <th
        key={`cell-${cellIndex}`}
        scope={columnHeaderRow ? 'col' : 'row'}
        {...spanProps}
      >
        {cell.text}
      </th>
    )
  })
}

export function InflectionTables({
  entry,
  source,
  headingLevel = 2,
}: InflectionTablesProps) {
  const generatedId = useId()
  if (entry.inflections.length === 0) return null
  const Heading = headingLevel === 3 ? 'h3' : 'h2'

  return (
    <>
      {entry.inflections.map((section, index) => {
        const headingId = `${generatedId}-section-${index}`
        return (
          <section
            className="inflection-section"
            key={`${section.title}-${index}`}
            aria-labelledby={headingId}
          >
            <Heading id={headingId}>{section.title}</Heading>
            {section.tables.map((table, tableIndex) => {
              const firstRow = table.rows[0]
              const hasColumnHeaderRow =
                firstRow !== undefined &&
                firstRow.cells.length > 1 &&
                firstRow.cells.every((cell) => cell.header)
              const headerRow = hasColumnHeaderRow ? firstRow : undefined
              const bodyRows = headerRow ? table.rows.slice(1) : table.rows
              return (
                <div
                  className="table-scroll"
                  role="region"
                  aria-label={`${section.title} table ${tableIndex + 1} for ${entry.title}`}
                  tabIndex={0}
                  dir={source.direction}
                  key={`${section.title}-${tableIndex}`}
                >
                  <table
                    className="inflection-table"
                    lang={source.code}
                    dir={source.direction}
                  >
                    {table.caption ? <caption>{table.caption}</caption> : null}
                    {headerRow ? (
                      <thead>
                        <tr>{renderCells(headerRow, true)}</tr>
                      </thead>
                    ) : null}
                    <tbody>
                      {bodyRows.map((row, rowIndex) => (
                        <tr key={`row-${rowIndex}`}>
                          {renderCells(row, false)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            })}
          </section>
        )
      })}
    </>
  )
}
