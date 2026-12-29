import { useEffect, useRef, useState } from 'react'
import { Box, FileText, House, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import AdminAccess from './AdminAccess'
import PageContent, { type Page } from './PageContent'
import project from './generated.json'

const { include_admin, include_user, project_name } = project
type Screen = typeof project.screen & { activePageId: string, pages: Page[] }
const { screens } = project as { screen: typeof project.screen, screens?: Partial<Record<'user' | 'admin', Screen>> }
function pageName(page: Page) {
  return page.title.trim() || (page.id === 'home' ? '홈' : '제목 없음')
}
const mobile = window.matchMedia('(width < 1024px)')

function Home({ logout }: { logout?: () => void }) {
  const admin = !!logout
  const label = admin ? '관리자' : '사용자'
  const screen = screens?.[admin ? 'admin' : 'user'] ?? {
    ...project.screen, activePageId: 'home',
    pages: [{ id: 'home', title: project.screen.title, menuLabel: project.screen.title, blocks: [] }],
  }
  const [selected, setSelected] = useState(screen.activePageId)
  const page = screen.pages.find(item => item.id === selected) ?? screen.pages[0]
  const greet = page.id === 'home' && screen.showGreeting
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
      {screen.pages.map(item => {
        const name = item.menuLabel.trim() || pageName(item)
        return (
          <button key={item.id} className="home-link" aria-current={page === item ? 'page' : undefined}
            title={name} aria-label={name} onClick={() => { setSelected(item.id); drawer.current?.close() }}>
            {item.id === 'home' ? <House /> : <FileText />}<span>{name}</span>
          </button>
        )
      })}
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
          <strong>{pageName(page)}</strong>
          {screen.showProfile && <span className="profile"><b>{admin ? 'A' : 'U'}</b>{label}</span>}
          {logout && <button className="logout" onClick={logout}><LogOut />로그아웃</button>}
        </header>
        <main key={page.id} aria-label={label + ' ' + pageName(page)}
          tabIndex={greet || screen.showEmpty || page.blocks.length ? 0 : undefined}>
          {greet && <h1>{screen.greeting} <span>{label}님!</span></h1>}
          <PageContent page={page} pages={screen.pages} onNavigate={setSelected} />
          {screen.showEmpty && !page.blocks.length && (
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
  if (path === '/' && include_user) return <Home />
  if (include_admin && /^\/(login|admin)\/?$/.test(path)) {
    return <AdminAccess home={Home} />
  }
  return (
    <main>
      <h1>페이지를 찾을 수 없습니다</h1>
      <a href={include_user ? '/' : '/login'}>홈으로 돌아가기</a>
    </main>
  )
}
