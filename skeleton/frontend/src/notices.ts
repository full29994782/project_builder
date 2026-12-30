import type { Entry, Source, Status } from './records'

const unavailable = 'DB 설정과 마이그레이션이 필요합니다. 서버 연결과 API 주소도 확인하세요.'
const invalid = '공지 응답 형식을 확인할 수 없습니다.'
type Notice = {
  id: number, title: string, body: string, status: Status,
  created_at: string, updated_at: string, published_at: string | null
}

function timestamp(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
}

function parse(data: Notice, admin: boolean, expectedId?: number): Entry {
  if (!Number.isSafeInteger(data?.id) || data.id < 1 || (expectedId !== undefined && expectedId !== data.id)
    || typeof data.title !== 'string' || typeof data.body !== 'string'
    || !['draft', 'published', 'unpublished'].includes(data.status)
    || !timestamp(data.updated_at) || !timestamp(data.created_at)
    || (data.status === 'published' ? !timestamp(data.published_at) : !admin || data.published_at !== null)) {
    throw new Error(invalid)
  }
  return { id: data.id, values: { title: data.title, body: data.body }, status: data.status,
    updated: data.updated_at, published: data.published_at }
}

export function noticeSource(access?: { token: string, denied: (error: string) => void }): Source {
  const base = access ? '/api/admin/notices' : '/api/notices'
  async function request(method: string, suffix: string, signal: AbortSignal, input?: object) {
    if (!access && method !== 'GET') throw new Error('관리자 권한이 필요합니다.')
    const headers = new Headers()
    if (access) headers.set('Authorization', 'Bearer ' + access.token)
    if (input) headers.set('Content-Type', 'application/json')
    const response = await fetch(base + suffix, {
      method, headers, body: input && JSON.stringify(input),
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      cache: 'no-store', credentials: 'omit', redirect: 'error',
    }).catch(() => { throw new Error(unavailable) })
    signal.throwIfAborted()
    if (method === 'DELETE' && response.status === 204) return
    const data = await response.json().catch(() => null)
    signal.throwIfAborted()
    if (response.status === 401 || response.status === 403) {
      const message = response.status === 401 ? '로그인이 만료되었습니다. 다시 로그인하세요.'
        : data?.detail === 'password_change_required' ? '먼저 초기 비밀번호를 변경하세요.' : '관리자 권한이 없습니다.'
      access?.denied(message)
      throw new Error(message)
    }
    if (response.status === 404 && data?.detail === 'notice_not_found') throw new Error('공지를 찾을 수 없습니다.')
    if (response.status === 409) throw new Error('상태가 변경되었습니다. 목록을 다시 검색하세요.')
    if (response.status === 422) throw new Error('공지 제목과 본문, 검색 조건을 확인하세요.')
    if (response.status === 503 && data?.detail === 'auth_unavailable') throw new Error('인증 서버의 서명 키 설정이 필요합니다.')
    if (!response.ok || !data || method === 'DELETE') throw new Error(unavailable)
    return data
  }
  return {
    sample: false,
    async list(filter, signal) {
      const params = new URLSearchParams()
      if (filter.text.trim()) params.set('q', filter.text.trim())
      if (access && filter.status) params.set('status', filter.status)
      const result = await request('GET', params.size ? '?' + params.toString() : '', signal)
      if (!Array.isArray(result.items) || result.items.length !== result.total) throw new Error(invalid)
      return result.items.map((item: Notice) => parse(item, !!access))
    },
    async read(id, signal) {
      return parse(await request('GET', '/' + id, signal), !!access, id)
    },
    async save(item, { title, body }, publish, signal) {
      const input = { title, body, publish }
      const result = await request(item ? 'PUT' : 'POST', item ? '/' + item.id : '', signal, input)
      return parse(result, true, item?.id)
    },
    async transition(item, action, signal) {
      return parse(await request('POST', '/' + item.id + '/' + action, signal), true, item.id)
    },
    async remove(id, signal) {
      await request('DELETE', '/' + id, signal)
    },
  }
}
