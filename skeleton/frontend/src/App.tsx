import { useEffect, useMemo, useRef, useState } from 'react'
import { Box, FileText, House, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import AdminAccess, { type AdminSession } from './AdminAccess'
import RecordPage from './RecordPage'
import { sampleStore } from './records'
import { resourceSource } from './resources'
import { noticeSource } from './notices'
import { roleScreen, route } from './routes'
import PageContent, { type Page } from './PageContent'
import project from './generated.json'

const { include_admin, include_user, project_name } = project
function pageName(page: Page) {
  return page.title.trim() || (page.id === 'home' ? '홈' : '제목 없음')
}
const mobile = window.matchMedia('(width < 1024px)')

function Home({ logout, token, denied }: Partial<AdminSession>) {
  const admin = !!logout
  const label = admin ? '관리자' : '사용자'
  const [screen] = useState(() => roleScreen(admin))
  const [selected, setSelected] = useState(() => route(location.pathname, admin)!)
  const { page, detailId } = selected
  const entity = screen.entities?.find(item => page.kind === 'manage' && item.name === page.entity)
  const [partners] = useState(() => sampleStore())
  const source = useMemo(() => {
    if (page.kind !== 'manage') return
    if (admin && (!token || !denied)) return
    const access = token && denied ? { token, denied } : undefined
    if (page.entity === 'notices') return noticeSource(access)
    if (entity) return resourceSource(entity, access)
    // Legacy partner samples only. A missing API cannot silently convert DB writes to samples.
    if (page.entity === 'partners' && admin && page.source === 'sample') return partners(page)
  }, [page, entity, partners, admin, token, denied])
  function navigate(id: string, detailId?: number) {
    const page = screen.pages.find(item => item.id === id)
    if (!page) return
    const base = page.path ?? (admin ? '/admin' : '/')
    const path = detailId ? base + '/' + detailId : base
    if (location.pathname !== path || selected.page.id !== id) history.pushState({ id }, '', path)
    setSelected({ page, detailId })
  }
  useEffect(() => {
    if (page.path && !detailId && location.pathname !== page.path) history.replaceState({ id: page.id }, '', page.path)
    const back = () => {
      const next = route(location.pathname, admin, history.state?.id)
      if (next) setSelected(next)
      else location.reload()
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [admin, page, detailId])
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
            title={name} aria-label={name} onClick={() => { navigate(item.id); drawer.current?.close() }}>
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
          {page.kind === 'manage' && source
            ? <RecordPage view={page} entity={entity} source={source} detailId={detailId}
                onDetail={admin ? undefined : id => navigate(page.id, id)} />
            : <PageContent page={page} pages={screen.pages} onNavigate={navigate} entities={screen.entities}
                runtime={{ access: token && denied ? { token, denied } : undefined }} />}
          {screen.showEmpty && !page.kind && !page.blocks.length && (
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
  if (include_user && route(path, false)) return <Home />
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
