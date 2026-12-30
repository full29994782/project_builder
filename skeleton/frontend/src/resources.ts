import { formValues, type Entity, type Entry, type Source, type Values, type sampleStore } from './records.ts'

export type Access = { token: string, denied: (message: string) => void }
export type Runtime = {
  access?: Access
  samples?: (entity: Entity) => ReturnType<typeof sampleStore>
}

export const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
export const invalid = '서버 응답 형식을 확인할 수 없습니다.'
const denied = '이 작업을 수행할 권한이 없습니다.'
const unavailable = 'API 연결과 생성한 앱의 DB 설정, 마이그레이션을 확인하세요.'
const issues: Record<string, string> = {
  record_not_found: '항목을 찾을 수 없습니다.',
  duplicate_value: '중복된 값이 있습니다. 입력한 값을 확인하세요.',
  invalid_record: '입력값과 필수 항목을 확인하세요.',
  file_too_large: '2 MiB 이하의 파일을 선택하세요. 압축을 풀면 16 MiB 이하여야 합니다.',
  invalid_xlsx: '수식과 매크로가 없는 단일 시트 .xlsx 파일을 선택하세요.',
  invalid_headers: '첫 행의 열 이름과 중복 또는 빈 열을 확인하세요.',
  too_many_rows: '첫 행을 제외한 1,000행까지 처리할 수 있습니다.',
  too_many_columns: '50열까지 처리할 수 있습니다.',
  invalid_rows: '값이나 중복 여부가 변경되었습니다. 파일을 확인하고 다시 미리보세요.',
}

export function resourcePath(entity: Entity, access?: Access, write = false) {
  const permissions = entity.permissions[access ? 'admin' : 'user']
  if (!permissions.read || (write && (!access || !permissions.write))
    || !/^[a-z][a-z0-9_]{0,39}$/.test(entity.name) || entity.path !== '/' + entity.name) throw new Error(denied)
  return (access ? '/api/admin' : '/api') + entity.path
}

export async function requestData(path: string, method: string, signal: AbortSignal, access?: Access, body?: File | string) {
  const headers = new Headers()
  if (access) headers.set('Authorization', 'Bearer ' + access.token)
  if (body) headers.set('Content-Type', typeof body === 'string' ? 'application/json' : workbookType)
  const response = await fetch(path, {
    method, headers, body, signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    credentials: 'omit', redirect: 'error', cache: 'no-store',
  }).catch(() => { throw new Error(unavailable) })
  signal.throwIfAborted()
  if (method === 'DELETE' && response.status === 204) return
  const data = await response.json().catch(() => null)
  signal.throwIfAborted()
  if (response.status === 401 || response.status === 403) {
    const message = response.status === 401 ? '로그인이 만료되었습니다. 다시 로그인하세요.' : denied
    access?.denied(message)
    throw new Error(message)
  }
  if (!response.ok) {
    if (typeof data?.detail === 'string' && Object.hasOwn(issues, data.detail)) throw new Error(issues[data.detail])
    throw new Error(path === '/api/xlsx/preview' ? '엑셀 미리보기 API와 파일 형식을 확인하세요.' : unavailable)
  }
  if (method === 'DELETE' || !data || typeof data !== 'object') throw new Error(invalid)
  return data
}

function serialize(entity: Entity, input: Values) {
  const values = formValues(entity.fields, input)
  return JSON.stringify(Object.fromEntries(entity.fields.map(({ name, type }) => {
    const value = values[name]
    return [name, !value ? null : type === 'number' ? Number(value) : type === 'checkbox' ? value === 'true' : value]
  })))
}

function entry(entity: Entity, data: Record<string, unknown>, expectedId?: number): Entry {
  const id = data?.id
  const updated = data?.updated_at
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1 || (expectedId !== undefined && id !== expectedId)
    || typeof updated !== 'string' || !Number.isFinite(Date.parse(updated))) throw new Error(invalid)
  const values: Values = {}
  for (const { name, type, required } of entity.fields) {
    const value = data[name]
    const expected = type === 'number' ? 'number' : type === 'checkbox' ? 'boolean' : 'string'
    if (value === null ? required : typeof value !== expected) throw new Error(invalid)
    values[name] = value === null ? '' : String(value)
  }
  return { id, updated, status: 'draft', values }
}

export function resourceSource(entity: Entity, access?: Access): Source {
  return {
    sample: false,
    async list({ text }, signal) {
      const suffix = text.trim() ? '?' + new URLSearchParams({ q: text.trim() }) : ''
      const result = await requestData(resourcePath(entity, access) + suffix, 'GET', signal, access)
      if (!Array.isArray(result.items) || result.total !== result.items.length) throw new Error(invalid)
      return result.items.map((row: Record<string, unknown>) => entry(entity, row))
    },
    async read(id, signal) {
      const row = await requestData(resourcePath(entity, access) + '/' + id, 'GET', signal, access)
      return entry(entity, row, id)
    },
    async save(item, input, publish, signal) {
      if (publish) throw new Error(denied)
      const base = resourcePath(entity, access, true)
      const result = await requestData(item ? base + '/' + item.id : base, item ? 'PUT' : 'POST',
        signal, access, serialize(entity, input))
      return entry(entity, result, item?.id)
    },
    async remove(id, signal) {
      await requestData(resourcePath(entity, access, true) + '/' + id, 'DELETE', signal, access)
    },
    async transition() { throw new Error(denied) },
  }
}
