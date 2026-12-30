import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Plus, RotateCcw, Search } from 'lucide-react'
import {
  emptyFilter, filterEntries, displayValue, formValues, statuses,
  type Entity, type Entry, type Filter, type RecordView, type Source, type Values,
} from './records'
import FieldInput from './FieldInput'
import './records.css'

type Props = {
  view: RecordView & { title: string }
  entity?: Entity
  source: Source
  detailId?: number
  onDetail?: (id?: number) => void
}

const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' })
function day(value: string) {
  return date.format(new Date(value)).replaceAll('-', '.')
}

function Modal({ title, children, close }: { title: string, children: ReactNode, close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    const trigger = document.activeElement
    dialog.showModal()
    return () => {
      dialog.close()
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); close() }}
      onClick={event => {
        if (event.target !== event.currentTarget) return
        const rect = event.currentTarget.getBoundingClientRect()
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close()
      }}>
      <h3>{title}</h3>
      {children}
    </dialog>
  )
}

function Detail({ id, source, view, close, noun }: Pick<Props, 'view' | 'source'> & {
  id: number, close: () => void, noun: string
}) {
  const [entry, setEntry] = useState<Entry>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    source.read(id, signal).then(item => {
      if (!signal.aborted) setEntry(item)
    }).catch(e => { if (!signal.aborted) setError(e.message) })
    return () => controller.abort()
  }, [source, id, retry])
  return (
    <Modal title={noun + ' 상세'} close={close}>
      {entry ? <>
        {view.fields.filter(field => Object.hasOwn(entry.values, field.name)).map(field => (
          <p key={field.name} className="record-detail"><b>{field.label}</b>{displayValue(field, entry.values[field.name])}</p>
        ))}
        <p className="record-meta">
          {view.search.status && <span className="record-status" data-status={entry.status}>{statuses[entry.status]}</span>}
          {view.path === '/notices' ? '게시일 ' + day(entry.published!) : '최종 수정일 ' + day(entry.updated)}
        </p>
      </> : error ? <p role="alert">{error}</p> : <p role="status">불러오는 중…</p>}
      <div className="record-footer">
        {error && <button onClick={() => { setError(''); setRetry(retry + 1) }}>다시 시도</button>}
        <button className="solid" onClick={close}>목록으로</button>
      </div>
    </Modal>
  )
}

type Task = { mode: 'edit', item?: Entry } | { mode: 'delete', item: Entry }
function EditDialog({ task, source, view, close, saved, noun }: Pick<Props, 'view' | 'source'> & {
  task: Task, close: () => void, saved: (item: Entry, deleted: boolean) => void, noun: string
}) {
  const { item, mode } = task
  const [values, setValues] = useState<Values>(item?.values ?? {})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const title = noun + (mode === 'delete' ? ' 삭제' : item ? ' 수정' : ' 등록')
  const fields = view.form.map(name => view.fields.find(field => field.name === name)!)
  const dirty = fields.some(({ name }) => (values[name] ?? '') !== (item?.values[name] ?? ''))
  const canPublish = view.actions.includes('publish') && item?.status !== 'published'
  function cancel() {
    if (!pending.current && (!dirty || window.confirm('저장하지 않은 변경을 버리시겠어요?'))) close()
  }
  async function submit(publish: boolean) {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const { signal } = controller
      if (mode === 'delete') {
        await source.remove(item.id, signal)
        if (!signal.aborted) saved(item, true)
      } else {
        const result = await source.save(item, formValues(fields, values), publish, signal)
        if (!signal.aborted) saved(result, false)
      }
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message)
    } finally {
      pending.current = null
      setBusy(false)
    }
  }
  return (
    <Modal title={title} close={cancel}>
      <form onSubmit={event => { event.preventDefault(); void submit(false) }}>
        {mode === 'delete' ? <p>“{item.values[view.form[0]]}” 항목을 삭제하시겠어요? 삭제한 항목은 복구할 수 없습니다.</p>
          : fields.map(field => (
            <FieldInput key={field.name} field={field} value={values[field.name] ?? ''} disabled={busy}
              change={value => setValues({ ...values, [field.name]: value })} />
          ))}
        {error && <p role="alert">{error}</p>}
        <div className="record-footer">
          <button type="button" disabled={busy} onClick={cancel}>취소</button>
          {mode === 'delete' ? <button className="remove" type="submit" disabled={busy}>삭제</button> : <>
            <button type="submit" className={canPublish ? '' : 'solid'} disabled={busy}>
              {item && item.status !== 'draft' ? '변경 저장' : canPublish ? '임시저장' : '저장'}
            </button>
            {canPublish && <button className="solid" type="button" disabled={busy} onClick={() => submit(true)}>
              {item?.status === 'unpublished' ? '재게시' : '게시'}
            </button>}
          </>}
        </div>
      </form>
    </Modal>
  )
}

export default function RecordPage({ source, view: definition, entity, detailId, onDetail }: Props) {
  const view = entity ? {
    ...definition,
    fields: definition.fields.map(field => entity.fields.find(item => item.name === field.name) ?? field),
  } : definition
  const [input, setInput] = useState(emptyFilter)
  const [filter, setFilter] = useState(emptyFilter)
  const [items, setItems] = useState<Entry[]>()
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [task, setTask] = useState<Task>()
  const [selected, setSelected] = useState<number>()
  const [menu, setMenu] = useState<number>()
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const detail = onDetail ? detailId : selected
  const showDetail = onDetail ?? setSelected
  const noun = entity?.label ?? (view.entity === 'notices' ? '공지' : '거래처')
  const primary = view.entity === 'notices' ? 'title' : (view.columns.find(name => name !== 'updated_at') ?? view.fields[1].name)
  const columns = view.columns.includes(primary) ? view.columns : [primary, ...view.columns]
  const label = (name: string) => view.fields.find(field => field.name === name)!.label
  const placeholder = view.search.fields.map(label).join(' 또는 ') + ' 검색'
  const searching = !!(filter.text || filter.status)
  const loading = !loadError && !items
  useEffect(() => {
    const controller = new AbortController()
    source.list(filter, controller.signal).then(result => {
      if (!controller.signal.aborted) setItems(result)
    }).catch(e => { if (!controller.signal.aborted) setLoadError(e.message) })
    return () => controller.abort()
  }, [filter, source])
  useEffect(() => () => pending.current?.abort(), [])

  function search(next: Filter) {
    setInput(next)
    setError('')
    setLoadError('')
    setItems(undefined)
    setMenu(undefined)
    setFilter({ text: next.text.trim(), status: next.status })
  }
  function saved(item: Entry, deleted: boolean) {
    const other = items!.filter(row => row.id !== item.id)
    setItems(filterEntries(deleted ? other : [item, ...other], view, filter))
    setTask(undefined)
    setError('')
  }
  async function transition(item: Entry, action: 'publish' | 'unpublish') {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      const result = await source.transition(item, action, controller.signal)
      if (!controller.signal.aborted) saved(result, false)
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message)
    } finally {
      pending.current = null
      setBusy(false)
    }
  }
  function actions(item: Entry) {
    const step = view.transitions.find(step => step.from === item.status)
    return (
      <td>
        <button className="record-menu" aria-expanded={menu === item.id}
          onClick={() => setMenu(menu === item.id ? undefined : item.id)}>작업 {menu === item.id ? '닫기' : '보기'}</button>
        <div className="record-actions" data-open={menu === item.id}>
          {view.actions.includes('update') && <button disabled={busy} onClick={() => setTask({ mode: 'edit', item })}>수정</button>}
          {step && view.actions.includes(step.action) && <button disabled={busy} onClick={() => transition(item, step.action)}>
            {step.action === 'unpublish' ? '게시 중지' : item.status === 'unpublished' ? '재게시' : '게시'}
          </button>}
          {view.actions.includes('delete') && <button disabled={busy} className="danger" onClick={() => setTask({ mode: 'delete', item })}>삭제</button>}
        </div>
      </td>
    )
  }
  function cell(item: Entry, name: string) {
    const field = view.fields.find(field => field.name === name)!
    if (name === primary) return (
      <button className="record-title" onClick={() => showDetail(item.id)}>
        {displayValue(field, item.values[name])}
      </button>
    )
    if (name === 'status') return <span className="record-status" data-status={item.status}>{statuses[item.status]}</span>
    if (name === 'published_at' || name === 'updated_at') {
      const value = name === 'published_at' ? item.published : item.updated
      return value ? <time dateTime={value}>{day(value)}</time> : '—'
    }
    return displayValue(field, item.values[name])
  }
  const add = view.actions.includes('create') && (
    <button className="solid" disabled={busy || !items} onClick={() => setTask({ mode: 'edit' })}><Plus />{noun} 등록</button>
  )
  const reset = <button type="button" disabled={busy} onClick={() => search(emptyFilter)}><RotateCcw />초기화</button>
  return (
    <section className="records" aria-label={view.title || noun}>
      <div className="record-heading">
        <h2>{view.title || noun}</h2>
        {source.sample && <span className="sample-tag">샘플 데이터</span>}
        {add}
      </div>
      <form className="record-filters" role="search" onSubmit={event => { event.preventDefault(); if (!busy) search(input) }}>
        <div className="record-query">
          <input type="search" aria-label={placeholder} placeholder={placeholder} value={input.text}
            onChange={e => setInput({ ...input, text: e.target.value })} />
        </div>
        {view.search.status && (
          <select aria-label="상태" value={input.status} onChange={e => setInput({ ...input, status: e.target.value as Filter['status'] })}>
            <option value="">상태 전체</option>
            {Object.entries(statuses).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        )}
        {view.search.resetPosition === 'afterStatus' && reset}
        <button className="solid" disabled={busy} type="submit"><Search />검색</button>
        {view.search.resetPosition === 'end' && reset}
      </form>
      <div className="record-meta" role="status">
        {loading ? '불러오는 중…' : items && <><span>{searching ? '검색 결과' : '전체'} <b>{items.length}</b>건</span><span>최신 수정순</span></>}
      </div>
      {error && <p role="alert">{error}</p>}
      {loadError ? <div className="record-empty"><p role="alert">{loadError}</p>
        <button onClick={() => search(filter)}>다시 시도</button></div>
        : items && (items.length ? (
          <div className="record-scroll"><table aria-label={noun + ' 목록'}>
            <thead><tr>
              {columns.map(key => <th key={key} scope="col">{label(key)}</th>)}
              {!!view.actions.length && <th scope="col">작업</th>}
            </tr></thead>
            <tbody>{items.map(item => (
              <tr key={item.id}>
                {columns.map(key => <td key={key}>{cell(item, key)}</td>)}
                {!!view.actions.length && actions(item)}
              </tr>
            ))}</tbody>
          </table></div>
        ) : <div className="record-empty">
          <p>{searching ? '검색 결과가 없습니다' : add ? '첫 ' + noun + ' 등록을 시작하세요' : view.entity === 'notices' ? '게시된 공지가 없습니다' : '등록된 항목이 없습니다'}</p>
          {searching ? reset : add}
        </div>)}
      {task && <EditDialog task={task} noun={noun} view={view} source={source} saved={saved} close={() => setTask(undefined)} />}
      {detail !== undefined && <Detail key={detail} id={detail} noun={noun} view={view} source={source} close={() => showDetail(undefined)} />}
    </section>
  )
}
