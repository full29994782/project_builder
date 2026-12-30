import { useCallback, useEffect, useRef, useState, type ComponentType, type FormEvent } from 'react'
import { route } from './routes'
import { ArrowLeft, ArrowRight, LogOut, ShieldCheck } from 'lucide-react'
import { AuthError, changePassword, login, passwordError, remainingTime, verify, type Session } from './auth'
import project from './generated.json'
import './login.css'

function message(error: unknown) {
  return error instanceof AuthError ? error.message : '인증에 실패했습니다. 다시 로그인하세요.'
}

export type AdminSession = { logout: () => void, token: string, denied: (message: string) => void }

export default function AdminAccess({ home: Home }: { home: ComponentType<AdminSession> }) {
  const [session, setSession] = useState<Session | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  const [destination] = useState(() => {
    const path = history.state?.destination
    return typeof path === 'string' && route(path, true) ? path : '/admin'
  })
  const changing = !!session?.changeRequired

  const signOut = useCallback((notice = '', error = '') => {
    pending.current?.abort()
    pending.current = null
    setBusy(false)
    setSession(null)
    setNotice(notice)
    setError(error)
    history.replaceState(null, '', '/login')
  }, [])

  useEffect(() => {
    // 뒤로 가기로 페이지 캐시를 복원해도 이전 인증 상태는 재사용하지 않는다.
    const leave = () => {
      pending.current?.abort()
      pending.current = null
      setSession(null)
    }
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) signOut()
    }
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', restore)
    return () => {
      pending.current?.abort()
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', restore)
    }
  }, [signOut])

  useEffect(() => {
    if (!session) return
    const controller = new AbortController()
    const { signal } = controller
    const expire = () => signOut('', '로그인이 만료되었습니다. 다시 로그인하세요.')
    const remaining = remainingTime(session.token)
    const timeout = remaining === undefined ? undefined : window.setTimeout(expire, remaining)
    let checking = false
    async function refresh() {
      if (!session || checking || document.hidden || pending.current) return
      checking = true
      try {
        const required = await verify(session, signal)
        if (!signal.aborted && required !== session.changeRequired) expire()
      } catch (error) {
        if (!signal.aborted) signOut('', message(error))
      } finally {
        checking = false
      }
    }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearTimeout(timeout)
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [session, signOut])

  const logout = () => signOut('로그아웃했습니다.')
  const denied = useCallback((error: string) => signOut('', error), [signOut])
  if (session && !changing) return <Home logout={logout} token={session.token} denied={denied} />

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const form = event.currentTarget
    const values = new FormData(form)
    const get = (name: string) => String(values.get(name) ?? '')
    const current = get('password')
    const next = get('next')
    const issue = session && passwordError(current, next, get('confirm'))
    if (issue) return setError(issue)

    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller
    setBusy(true)
    setError('')
    setNotice('')
    form.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(input => { input.value = '' })
    try {
      if (session) {
        await changePassword(session.token, current, next, signal)
        if (!signal.aborted) signOut('비밀번호가 변경되었습니다. 새 비밀번호로 다시 로그인하세요.')
      } else {
        const result = await login(get('username').trim(), current, signal)
        if (signal.aborted) return
        setSession(result)
        if (!result.changeRequired) history.replaceState(null, '', destination)
      }
    } catch (error) {
      if (signal.aborted) return
      if (session && (!(error instanceof AuthError) || error.endSession)) signOut('', message(error))
      else setError(message(error))
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }

  return (
    <main className="access">
      <div className="access-brand"><img src="/mark.svg" alt="" />{project.project_name}</div>
      <div className="access-body">
        <img className="orbit" src="/orbit.svg" alt="" />
        <form key={changing ? 'change' : 'login'} method="post" autoComplete="off" onSubmit={submit}>
          <div className="access-mode"><ShieldCheck />ADMIN ACCESS</div>
          <h1>{changing ? '첫 로그인 비밀번호 변경' : '관리자 로그인'}</h1>
          {changing && <p>현재와 다른 비밀번호를 8자 이상, UTF-8 72바이트 이하로 설정하세요.</p>}
          {notice && <p role="status">{notice}</p>}
          {!changing && <label>아이디
            <input name="username" autoComplete="off" required pattern=".*\S.*" spellCheck={false}
              autoCapitalize="none" readOnly={busy} />
          </label>}
          <label>{changing ? '현재 비밀번호' : '비밀번호'}
            <input name="password" type="password" autoComplete="new-password" required readOnly={busy} />
          </label>
          {changing && <>
            <label>새 비밀번호
              <input name="next" type="password" autoComplete="new-password" required readOnly={busy} />
            </label>
            <label>새 비밀번호 확인
              <input name="confirm" type="password" autoComplete="new-password" required readOnly={busy} />
            </label>
          </>}
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={busy}>
            {busy ? '확인 중…' : changing ? '비밀번호 변경' : '로그인'}<ArrowRight />
          </button>
          {changing ? <button type="button" onClick={logout}><LogOut />로그아웃</button>
            : project.include_user && <a href="/"><ArrowLeft />사용자 홈으로</a>}
        </form>
      </div>
    </main>
  )
}
