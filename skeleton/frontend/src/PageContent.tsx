import './content.css'

export type Block = {
  id: string
  type: 'text' | 'list' | 'table' | 'button'
  text: string
  items: string[]
  columns: string[]
  rows: string[][]
  targetPageId: string
}

export type Page = { id: string, title: string, menuLabel: string, blocks: Block[] }

// All content is text. A button can only select a page in this menu.
export default function PageContent({ page, pages, onNavigate }: {
  page: Page, pages: Page[], onNavigate: (id: string) => void
}) {
  return page.blocks.map(({ id, type, text, items, columns, rows, targetPageId }) => {
    switch (type) {
      case 'text':
        return <p key={id} className="page-block">{text}</p>
      case 'list':
        return (
          <div key={id} className="page-block">
            {text && <strong>{text}</strong>}
            <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </div>
        )
      case 'table':
        return (
          <div key={id} className="page-block table-wrap" tabIndex={0} role="region" aria-label={text || '표'}>
            <table>
              {text && <caption>{text}</caption>}
              <thead><tr>{columns.map((column, i) => <th key={i} scope="col">{column}</th>)}</tr></thead>
              <tbody>{rows.map((row, i) => (
                <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        )
      case 'button':
        return (
          <button key={id} className="page-block page-action"
            disabled={!targetPageId || !pages.some(item => item.id === targetPageId)}
            title={targetPageId ? undefined : '이동할 페이지가 없습니다'}
            onClick={() => onNavigate(targetPageId)}>{text}</button>
        )
    }
  })
}
