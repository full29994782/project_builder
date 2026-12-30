import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { X } from 'lucide-react'
import FieldInput from './FieldInput'
import WorkbookInput from './WorkbookInput'
import { formValues, type Entity, type Field, type RecordView, type Values } from './records'
import { resourceSource, type Runtime } from './resources'
import type { Mapping } from './workbook'
import './content.css'

type Style = {
  tone?: 'default' | 'muted' | 'primary' | 'danger'
  align?: 'start' | 'center' | 'end'
  gap?: 'sm' | 'md' | 'lg'
  width?: number, height?: number, color?: string, background?: string, fontSize?: number, radius?: number
}
export type Block = {
  id: string
  type: 'text' | 'list' | 'table' | 'button' | 'input' | 'form' | 'layout' | 'xlsx'
  text: string
  items: string[]
  columns: string[]
  rows: string[][]
  targetPageId: string
  style?: Style
  action?: { type: 'navigate' | 'submit' | 'create' | 'openModal', target: string }
  field?: Field
  fields?: Field[]
  layout?: 'row' | 'column' | 'card' | 'tabs' | 'modal'
  children?: Block[]
  entity?: string
  mapping?: Mapping[]
}

export type Page = { id: string, title: string, menuLabel: string, blocks: Block[] }
  & (RecordView | { kind?: never, path?: string })

type Props = {
  page: Page, pages: Page[], onNavigate: (id: string) => void, entities?: Entity[], runtime: Runtime
}

// Only render the supported CSS properties. Never spread model input onto a DOM node.
function styles(style: Style = {}): CSSProperties {
  const { width, height, color, background, fontSize, radius, gap, align } = style
  const rgb = background?.slice(1).match(/../g)?.map(channel => parseInt(channel, 16))
  const ink = rgb && (rgb[0] * .299 + rgb[1] * .587 + rgb[2] * .114 > 145 ? '#172640' : '#ffffff')
  return {
    width: width ? width + '%' : undefined, height, color: color ?? ink, backgroundColor: background, fontSize,
    borderRadius: radius, gap: gap && { sm: 8, md: 16, lg: 24 }[gap], alignSelf: align, textAlign: align,
  }
}

function Group({ block, children, open, close }: {
  block: Block, children: ReactNode[], open: boolean, close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState('')
  const { layout, text, style, children: entries = [] } = block
  const selected = entries.some(item => item.id === tab) ? tab : entries[0]?.id
  useEffect(() => {
    const el = dialog.current
    if (!el || !open) return
    el.showModal()
    return () => el.close()
  }, [open])
  const props = { className: 'page-block block-group', 'data-layout': layout, 'data-tone': style?.tone, style: styles(style) }
  if (layout === 'modal') return (
    <dialog ref={dialog} {...props} aria-label={text || '대화상자'} onCancel={close}>
      <div className="block-modal-title"><strong>{text}</strong><button aria-label="닫기" onClick={close}><X /></button></div>
      {children}
    </dialog>
  )
  return (
    <section {...props}>
      {text && <strong>{text}</strong>}
      {layout === 'tabs' ? <>
        <div className="block-tabs" role="group" aria-label={text || '탭'}>
          {entries.map((child, i) => (
            <button key={child.id} aria-pressed={child.id === selected} onClick={() => setTab(child.id)}>
              {child.text || child.field?.label || '탭 ' + (i + 1)}
            </button>
          ))}
        </div>
        {children.map((child, i) => <div key={entries[i].id} hidden={entries[i].id !== selected}>{child}</div>)}
      </> : children}
    </section>
  )
}

function EditForm({ block, id, runtime, entity, values, change, external }: {
  block: Block, id: string, runtime: Runtime, entity?: Entity, values: Values,
  change: (name: string, value: string) => void, external: boolean
}) {
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const fields = block.fields!
  const standalone = fields.length === 1
  async function submit() {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const input = formValues(fields, values)
      if (!block.action) return setMessage('입력값을 확인했습니다.')
      if (!entity || block.action.type !== 'create') throw new Error('저장 대상을 확인하세요.')
      if (runtime.samples) runtime.samples(entity).insert([input])
      else await resourceSource(entity, runtime.access).save(undefined, input, false, controller.signal)
      if (!controller.signal.aborted) setMessage(runtime.samples ? '샘플에 저장했습니다.' : '저장했습니다.')
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message)
    } finally {
      pending.current = null
      setBusy(false)
    }
  }
  return (
    <form className="page-block block-form" id={id} data-tone={block.style?.tone}
      style={styles(standalone ? { width: block.style?.width, align: block.style?.align } : block.style)}
      onSubmit={event => { event.preventDefault(); void submit() }}>
      {block.text && block.text !== fields[0]?.label && <strong>{block.text}</strong>}
      {fields.map(field => (
        <FieldInput key={field.name} field={field} disabled={busy} value={values[field.name] ?? ''}
          style={standalone ? styles({ ...block.style, width: undefined }) : undefined}
          change={value => { change(field.name, value); setError(''); setMessage('') }} />
      ))}
      {!external && <button type="submit" disabled={busy} className="page-action">{entity ? '저장' : '입력 확인'}</button>}
      {error && <p role="alert">{error}</p>}
      {(busy || message) && <p role="status">{busy ? '저장 중…' : message}</p>}
    </form>
  )
}

function flatten(blocks: Block[]): Block[] {
  return blocks.flatMap(block => [block, ...flatten(block.children ?? [])])
}

export default function PageContent({ page, pages, onNavigate, entities, runtime }: Props) {
  const prefix = useId()
  const [modal, setModal] = useState('')
  // Preserve typed content when a follow-up turns this input into a form with the same ID.
  // This state is scoped to the mounted role and page, outside chat, undo and generation data.
  const [input, setInput] = useState<Record<string, Values>>({})
  const blocks = flatten(page.blocks)
  const submits = new Set(blocks.filter(block => block.action?.type === 'submit').map(block => block.action!.target))
  function render(block: Block): ReactNode {
    const { id, type, text, items, columns, rows, targetPageId, field, style, action } = block
    const props = { className: 'page-block', style: styles(style), 'data-tone': style?.tone }
    const key = prefix + id
    const values = input[key] ?? {}
    function change(name: string, value: string) {
      setInput(prev => ({ ...prev, [key]: { ...prev[key], [name]: value } }))
    }
    switch (type) {
      case 'text':
        return <p key={id} {...props}>{text}</p>
      case 'list':
        return (
          <div key={id} {...props}>
            {text && <strong>{text}</strong>}
            <ul>{items.map((item, index) => <li key={index}>{item}</li>)}</ul>
          </div>
        )
      case 'table':
        return (
          <div key={id} {...props} className="page-block table-wrap" tabIndex={0} role="region" aria-label={text || '표'}>
            <table>
              {text && <caption>{text}</caption>}
              <thead><tr>{columns.map((column, i) => <th key={i} scope="col">{column}</th>)}</tr></thead>
              <tbody>{rows.map((row, i) => (
                <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        )
      case 'button': {
        const target = action?.target ?? targetPageId
        const submit = action?.type === 'submit'
        const show = action?.type === 'openModal'
        const disabled = !submit && !show && !pages.some(item => item.id === target)
        return (
          <button key={id} {...props} className="page-block page-action" disabled={disabled}
            type={submit ? 'submit' : 'button'} form={submit ? prefix + target : undefined}
            title={disabled ? '이동할 페이지가 없습니다' : undefined}
            onClick={submit ? undefined : () => show ? setModal(target) : onNavigate(target)}>{text}</button>
        )
      }
      case 'input':
        return (
          <section key={id} className="page-block block-form" data-tone={style?.tone}
            style={styles({ width: style?.width, align: style?.align })}>
            <FieldInput key={field!.type} field={field!} style={styles({ ...style, width: undefined })}
              value={values[field!.name] ?? ''} change={value => change(field!.name, value)} />
          </section>
        )
      case 'form':
        return <EditForm key={id} id={key} block={block} runtime={runtime} values={values} change={change}
          entity={entities?.find(entity => entity.name === action?.target)} external={submits.has(id)} />
      case 'layout':
        return <Group key={id} block={block} open={modal === id} close={() => setModal('')}>{block.children!.map(render)}</Group>
      case 'xlsx': {
        const entity = entities?.find(item => item.name === block.entity)
        return <div key={id} {...props}>
          <WorkbookInput key={JSON.stringify([block.mapping, entity])} title={text} runtime={runtime}
            target={entity && block.mapping ? { entity, mapping: block.mapping } : undefined} />
        </div>
      }
    }
  }
  return page.blocks.map(render)
}
