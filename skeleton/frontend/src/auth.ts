export type Session = { token: string, id: number, changeRequired: boolean }

const unavailable = '인증 서버를 사용할 수 없습니다. README.md에서 API 프록시 주소, 서버 설정과 DB 마이그레이션 절차를 확인하세요.'
const denied = '관리자 권한이 없습니다. 관리자 계정으로 로그인하세요.'
const expired = '로그인이 만료되었습니다. 다시 로그인하세요.'

// 만료 시 화면을 닫는 용도다. 권한과 토큰 유효성은 서버에서만 판정한다.
export function remainingTime(token: string) {
  try {
    const payload = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')
    const { exp } = JSON.parse(atob(payload))
    if (Number.isFinite(exp)) return exp * 1000 - Date.now()
  } catch {
    // JWT가 아닌 토큰은 /me에서 확인한다.
  }
}

// 오류 응답에는 입력값이 포함될 수 있으므로 고정된 안내만 표시한다.
export class AuthError extends Error {
  readonly endSession: boolean

  constructor(message: string, endSession = true) {
    super(message)
    this.endSession = endSession
  }
}

async function request(path: 'login' | 'me' | 'change-password', signal: AbortSignal,
  token?: string, body?: Record<string, string>) {
  const headers = new Headers()
  if (body) headers.set('Content-Type', 'application/json')
  if (token) headers.set('Authorization', 'Bearer ' + token)
  const response = await fetch('/api/auth/' + path, {
    method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body),
    cache: 'no-store', credentials: 'omit', redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  }).catch(() => { throw new AuthError(unavailable) })

  if (response.status === 401) throw new AuthError(token ? expired : '아이디 또는 비밀번호를 확인하세요.')
  if (response.status === 403) throw new AuthError(denied)
  if (response.status === 429) throw new AuthError('잠시 후 다시 시도하세요.', false)
  if (response.status === 400 || response.status === 422) {
    throw new AuthError(path === 'change-password'
      ? '현재 비밀번호와 새 비밀번호 조건을 확인하세요.' : '아이디와 비밀번호를 확인하세요.', false)
  }
  if (!response.ok) throw new AuthError(unavailable)
  if (path === 'change-password' && response.status === 204) return
  const result = await response.json().catch(() => null)
  if (!result || typeof result !== 'object') throw new AuthError(unavailable)
  return result
}

function checkAdmin(user: { id: number, username: string, role: string, must_change_password: boolean }) {
  if (!Number.isSafeInteger(user?.id) || typeof user.username !== 'string' || !user.username.trim()
    || typeof user.must_change_password !== 'boolean') throw new AuthError(unavailable)
  if (user.role !== 'admin') throw new AuthError(denied)
  return user
}

export async function verify(session: Session, signal: AbortSignal) {
  const user = checkAdmin(await request('me', signal, session.token))
  if (user.id !== session.id) throw new AuthError(expired)
  return user.must_change_password
}

export async function login(username: string, password: string, signal: AbortSignal): Promise<Session> {
  const result = await request('login', signal, undefined, { username, password })
  const token = result.access_token
  if (typeof token !== 'string' || !/^[!-~]+$/.test(token)
    || typeof result.token_type !== 'string' || result.token_type.toLowerCase() !== 'bearer') {
    throw new AuthError(unavailable)
  }
  const user = checkAdmin(result.user)
  const remaining = remainingTime(token)
  if (remaining !== undefined && remaining <= 0) throw new AuthError(expired)
  const session = { token, id: user.id, changeRequired: user.must_change_password }
  // 초기 토큰은 비밀번호 변경에만 쓴다. 홈 진입 전 서버의 현재 권한을 다시 확인한다.
  if (!session.changeRequired) session.changeRequired = await verify(session, signal)
  return session
}

export async function changePassword(token: string, current: string, next: string, signal: AbortSignal) {
  await request('change-password', signal, token, { current_password: current, new_password: next })
}

export function passwordError(current: string, next: string, confirm: string) {
  if (!next.trim() || [...next].length < 8 || new TextEncoder().encode(next).length > 72) {
    return '새 비밀번호는 8자 이상, UTF-8 72바이트 이하로 입력하세요.'
  }
  if (current === next) return '현재 비밀번호와 다른 비밀번호를 입력하세요.'
  if (next !== confirm) return '새 비밀번호가 일치하지 않습니다.'
}
