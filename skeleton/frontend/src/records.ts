export type Status = 'draft' | 'published' | 'unpublished'
export type Values = Record<string, string>
export type Entry = { id: number, values: Values, status: Status, updated: string, published?: string | null }
export type Filter = { text: string, status: Status | '' }
export type Field = {
  name: string
  label: string
  type: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox' | 'file' | 'status' | 'datetime'
  required: boolean
  unique?: boolean
  maxLength?: number
  min?: number
  max?: number
  options?: string[]
  placeholder?: string
}
export type Entity = {
  name: string, label: string, path: string, fields: Field[]
  permissions: Record<'user' | 'admin', { read: boolean, write: boolean }>
}
export type Action = 'create' | 'update' | 'delete' | 'publish' | 'unpublish'
export type RecordView = {
  kind: 'manage'
  entity: string
  path: string
  source: 'sample' | 'db'
  fields: Field[]
  columns: string[]
  search: { fields: string[], status: boolean, resetPosition: 'end' | 'afterStatus' }
  form: string[]
  actions: Action[]
  transitions: { from: Status, to: Status, action: 'publish' | 'unpublish' }[]
}

export type Source = {
  sample: boolean
  list: (filter: Filter, signal: AbortSignal) => Promise<Entry[]>
  read: (id: number, signal: AbortSignal) => Promise<Entry>
  save: (item: Entry | undefined, values: Values, publish: boolean, signal: AbortSignal) => Promise<Entry>
  transition: (item: Entry, action: 'publish' | 'unpublish', signal: AbortSignal) => Promise<Entry>
  remove: (id: number, signal: AbortSignal) => Promise<void>
}

export const statuses = { draft: '임시저장', published: '게시', unpublished: '게시 중지' }
export const emptyFilter: Filter = { text: '', status: '' }
export function displayValue(field: Field, value?: string) {
  if (field.type === 'checkbox') return value === 'true' ? '예' : '아니요'
  return value || '—'
}

export function filterEntries(entries: Entry[], view: RecordView, filter: Filter) {
  const text = filter.text.trim().toLowerCase()
  return entries.filter(item =>
    (view.path !== '/notices' || item.status === 'published')
    && (!filter.status || item.status === filter.status)
    && (!text || view.search.fields.some(key => item.values[key]?.toLowerCase().includes(text)))
  ).sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated) || b.id - a.id)
}

export function formValues(fields: Field[], input: Values) {
  const values: Values = {}
  for (const field of fields) {
    let value = (input[field.name] ?? '').trim()
    if (field.type === 'checkbox' && !value) value = 'false'
    if (field.required && (!value || (field.type === 'checkbox' && value !== 'true'))) {
      throw new Error(field.label + ' 항목을 입력하세요.')
    }
    if (field.maxLength && [...value].length > field.maxLength) throw new Error(field.label + ' 길이를 확인하세요.')
    if (value && field.type === 'number') {
      const n = Number(value)
      if (!Number.isFinite(n) || Math.abs(n) > Number.MAX_SAFE_INTEGER
        || n < (field.min ?? -Infinity) || n > (field.max ?? Infinity)) {
        throw new Error(field.label + ' 값의 범위를 확인하세요.')
      }
      value = String(n)
    }
    if (value && field.type === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(value)
      || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) {
      throw new Error(field.label + ' 날짜를 확인하세요.')
    }
    if ((value && field.type === 'select' && !field.options?.includes(value))
      || (field.type === 'checkbox' && !['true', 'false'].includes(value))) throw new Error(field.label + ' 선택을 확인하세요.')
    values[field.name] = value
  }
  return values
}

export function sampleStore(initial: Entry[] = [], fields: Field[] = []) {
  let entries = initial
  let next = Math.max(0, ...entries.map(item => item.id)) + 1
  function write(item: Entry | undefined, values: Values, status: Status) {
    if (item && !entries.some(entry => entry.id === item.id)) throw new Error('항목을 찾을 수 없습니다.')
    const updated = new Date().toISOString()
    const published = status === 'published' ? item?.published ?? updated : null
    const saved = { id: item?.id ?? next++, values, status, updated, published }
    entries = [saved, ...entries.filter(entry => entry.id !== saved.id)]
    return saved
  }
  function check(input: Values, except?: number, batch: Values[] = []) {
    const values = fields.length ? formValues(fields, input) : input
    for (const { name, label, unique } of fields) {
      if (unique && values[name] && (entries.some(e => e.id !== except && e.values[name] === values[name])
        || batch.some(row => row[name] === values[name]))) throw new Error(label + ' 값이 중복됩니다.')
    }
    return values
  }
  const source = (view: RecordView): Source => ({
    sample: true,
    async list(filter) {
      return filterEntries(entries, view, filter)
    },
    async read(id) {
      const found = entries.find(item => item.id === id && (view.path !== '/notices' || item.status === 'published'))
      if (!found) throw new Error('항목을 찾을 수 없습니다.')
      return found
    },
    async save(item, values, publish) {
      if (!view.actions.includes(item ? 'update' : 'create') || (publish && !view.actions.includes('publish'))) {
        throw new Error('관리자 권한이 필요합니다.')
      }
      return write(item, check(values, item?.id), publish ? 'published' : item?.status ?? 'draft')
    },
    async transition(item, action) {
      const step = view.transitions.find(step => step.from === item.status && step.action === action)
      if (!step || !view.actions.includes(action)) throw new Error('상태를 변경할 수 없습니다.')
      return write(item, item.values, step.to)
    },
    async remove(id) {
      if (!view.actions.includes('delete')) throw new Error('관리자 권한이 필요합니다.')
      entries = entries.filter(item => item.id !== id)
    },
  })
  // Validate the entire batch before committing even the first sample row.
  function insert(batch: Values[]) {
    const accepted: Values[] = []
    for (const values of batch) accepted.push(check(values, undefined, accepted))
    for (const values of accepted) write(undefined, values, 'draft')
    return accepted.length
  }
  return Object.assign(source, { insert })
}
