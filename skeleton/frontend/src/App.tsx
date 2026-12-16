import { useEffect, useRef, useState } from 'react'
import { Box, House, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import project from './generated.json'

const { screen, include_admin, include_user, project_name } = project
const page = screen.title.trim() || '홈'
const mobile = window.matchMedia('(width < 1024px)')

function Home({ admin }: { admin: boolean }) {
  const label = admin ? '관리자' : '사용자'
  const [collapsed, setCollapsed] = useState(screen.collapsed)
  const [narrow, setNarrow] = useState(mobile.matches)
  const drawer = useRef<HTMLDialogElement>(null)
  const toggle = narrow ? '메뉴 열기' : collapsed ? '사이드바 펼치기' : '사이드바 접기'

  useEffect(() => {
    function resize() {
      drawer.current?.close()
      setNarrow(mobile.matches)
    }
    mobile.addEventListener('change', resize)
    return () => mobile.removeEventListener('change', resize)
  }, [])

  const menu = (
    <nav className="sidebar" aria-label={label + ' 메뉴'}>
      <div className="brand">
        <Box /><strong title={project_name}>{project_name}</strong>
        {narrow && <button aria-label="메뉴 닫기" onClick={() => drawer.current?.close()}><X /></button>}
      </div>
      <button className="home-link" aria-current="page" title={page} onClick={() => drawer.current?.close()}>
        <House /><span>{page}</span>
      </button>
    </nav>
  )

  return (
    <div className="layout" data-role={admin ? 'admin' : 'user'} data-collapsed={!narrow && collapsed}>
      {narrow ? (
        <dialog ref={drawer} aria-label={label + ' 메뉴'} onClick={(event) => {
          if (event.target === event.currentTarget) drawer.current?.close()
        }}>
          {menu}
        </dialog>
      ) : menu}
      <div className="view">
        <header>
          <button
            title={toggle} aria-label={toggle} aria-haspopup={narrow ? 'dialog' : undefined}
            aria-expanded={narrow ? undefined : !collapsed}
            onClick={() => narrow ? drawer.current?.showModal() : setCollapsed(!collapsed)}
          >
            {narrow ? <Menu /> : collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <strong>{page}</strong>
          {screen.showProfile && <span className="profile"><b>{admin ? 'A' : 'U'}</b>{label}</span>}
        </header>
        <main aria-label={label + ' 홈'} tabIndex={screen.showGreeting || screen.showEmpty ? 0 : undefined}>
          {screen.showGreeting && <h1>{screen.greeting} <span>{label}님!</span></h1>}
          {screen.showEmpty && (
            <div className="empty">
              <img src="/empty.svg" alt="" />
              <h2>아직 콘텐츠가 없어요</h2>
              <p>추가한 콘텐츠가 이곳에 표시됩니다.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

export default function App() {
  const path = location.pathname
  if (path === '/' && include_user) return <Home admin={false} />
  if (include_admin && (path === '/admin' || path === '/admin/')) return <Home admin />
  return (
    <main>
      <h1>페이지를 찾을 수 없습니다</h1>
      <a href={include_user ? '/' : '/admin'}>홈으로 돌아가기</a>
    </main>
  )
}
