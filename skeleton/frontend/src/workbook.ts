import { formValues, type Entity, type Values } from './records.ts'
import { invalid, requestData, resourcePath, type Runtime } from './resources.ts'

export type Mapping = { column: string, field: string }
export type ImportTarget = { entity: Entity, mapping: Mapping[] }
type Row = { row: number, cells: string[], errors: string[], values?: Values }
export type Sheet = { columns: string[], rows: Row[], valid: boolean }

function cell(value: unknown) {
  if (value === null) return ''
  if (!['string', 'boolean', 'number'].includes(typeof value)) throw new Error(invalid)
  return String(value)
}

function rowError(error: string, entity: Entity) {
  const [field, reason] = error.split(':')
  const label = entity.fields.find(item => item.name === field)?.label ?? '입력값'
  return label + (reason === 'duplicate' ? ' 중복' : reason === 'required' ? ' 필수' : ' 형식 오류')
}

function mapped(rows: { row: number, values: Record<string, unknown>, errors: string[] }[], target: ImportTarget): Row[] {
  return rows.map(item => {
    if (!Number.isSafeInteger(item?.row) || item.row < 2 || !item.values || typeof item.values !== 'object'
      || !Array.isArray(item.errors) || !item.errors.every(error => typeof error === 'string')) throw new Error(invalid)
    return {
      row: item.row, cells: target.mapping.map(({ field }) => cell(item.values[field] ?? null)),
      errors: item.errors.map(error => rowError(error, target.entity)),
    }
  })
}

function samples(sheet: Sheet, { entity, mapping }: ImportTarget): Sheet {
  const indexes = mapping.map(({ column }) => sheet.columns.indexOf(column))
  if (indexes.includes(-1) || indexes.length !== sheet.columns.length) {
    throw new Error('첫 행에 표시된 열 이름을 사용하세요.')
  }
  const seen = new Map<string, Set<string>>()
  const rows = sheet.rows.map(({ row, cells }) => {
    const values = Object.fromEntries(mapping.map(({ field }, i) => [field, cells[indexes[i]]]))
    const errors: string[] = []
    for (const field of entity.fields) {
      const { name, unique, label } = field
      try {
        const value = formValues([field], values)[name]
        values[name] = value
        if (unique && value) {
          const used = seen.get(name) ?? new Set()
          if (used.has(value)) errors.push(label + ' 중복')
          used.add(value)
          seen.set(name, used)
        }
      } catch (e) { errors.push((e as Error).message) }
    }
    return { row, cells, values, errors }
  })
  return { ...sheet, rows, valid: rows.every(row => !row.errors.length) }
}

export async function previewWorkbook(file: File, target: ImportTarget | undefined, runtime: Runtime,
  signal: AbortSignal): Promise<Sheet> {
  if (!/\.xlsx$/i.test(file.name) || !file.size) throw new Error('내용이 있는 .xlsx 파일을 선택하세요.')
  if (file.size > 2 * 1024 * 1024) throw new Error('2 MiB 이하의 파일을 선택하세요.')
  // No authentication or stored data is sent to the local, read-only preview endpoint.
  const secured = target && !runtime.samples
  const path = secured ? resourcePath(target.entity, runtime.access, true) + '/import/preview' : '/api/xlsx/preview'
  const data = await requestData(path, 'POST', signal, secured ? runtime.access : undefined, file)
  if (!Array.isArray(data.rows) || data.rows.length !== data.total || data.total > 1000) throw new Error(invalid)
  if (secured) {
    const rows = mapped(data.rows, target)
    if (typeof data.valid !== 'boolean' || (data.valid && rows.some(row => row.errors.length))) throw new Error(invalid)
    return { columns: target.mapping.map(m => m.column), rows, valid: data.valid }
  }
  const { columns } = data
  if (!Array.isArray(columns) || !columns.length || columns.length > 50 || new Set(columns).size !== columns.length
    || !columns.every(name => typeof name === 'string' && name.trim())) throw new Error(invalid)
  const rows: Row[] = data.rows.map((row: unknown[], index: number) => {
    if (!Array.isArray(row) || row.length !== columns.length) throw new Error(invalid)
    return { row: index + 2, cells: row.map(cell), errors: [] }
  })
  const sheet = { columns, rows, valid: true }
  return target ? samples(sheet, target) : sheet
}

export async function confirmWorkbook(file: File, sheet: Sheet, target: ImportTarget, runtime: Runtime, signal: AbortSignal) {
  if (!sheet.valid || !sheet.rows.length || sheet.rows.some(row => row.errors.length)) throw new Error(invalid)
  if (runtime.samples) return runtime.samples(target.entity).insert(sheet.rows.map(row => row.values!))
  const path = resourcePath(target.entity, runtime.access, true) + '/import/confirm'
  const data = await requestData(path, 'POST', signal, runtime.access, file)
  if (data.inserted !== sheet.rows.length) throw new Error(invalid)
  return data.inserted as number
}
